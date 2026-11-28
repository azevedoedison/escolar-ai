// Rotas da criança: /chat, /conversations. Regras em openspec/changes/chat-crianca.

import { Hono, type Context } from 'hono';
import {
  classifyInput,
  classifyOutput,
  preFilter,
  safeResponse,
  type ModelClient,
  type SafetyDecision,
} from '@tata/safety';
import { verifyToken } from './auth';
import type { Generator } from './anthropic';
import { buildSystemPrompt } from './prompt';
import type { AlertService } from './alerts';
import type { ChatStore, ChildContext, SafetyEventInput } from './store';

export interface ChatDeps {
  store: ChatStore;
  generator: Generator;
  classifier: ModelClient;
  tokenSecret: string;
  /** Alertas aos responsáveis (M-32). Ausente: nenhum alerta é criado. */
  alerts?: AlertService;
  now?: () => number;
}

const HISTORY_LIMIT = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const owns = (store: ChatStore, childId: string, id: string) => UUID.test(id) && store.ownsConversation(childId, id);

export function createChatRoutes(deps: ChatDeps) {
  const routes = new Hono();
  const limits = { perMinute: 10, perDay: 200 };

  /** Só token de criança, de uma criança ativa da família do token. */
  async function authChild(c: Context): Promise<ChildContext | null> {
    const header = c.req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const claims = token ? verifyToken(token, deps.tokenSecret, deps.now?.()) : null;
    if (!claims || claims.role !== 'child') return null;
    const child = await deps.store.getChild(claims.sub);
    return child && child.familyId === claims.fam ? child : null;
  }

  /**
   * Decide e gera a resposta da Tatá para uma pergunta. Não grava nada: quem chama decide o que persistir.
   * `countUsage: false` (prévia do responsável) não conta no limite de uso da criança.
   */
  async function respond(
    child: ChildContext,
    text: string,
    history: { role: 'child' | 'tata'; content: string }[],
    opts: { countUsage: boolean },
  ) {
    const events: (Omit<SafetyEventInput, 'messageId'> & { target: 'child' | 'tata' })[] = [];
    const record = (
      target: 'child' | 'tata',
      layer: SafetyEventInput['layer'],
      category: string,
      decision: SafetyEventInput['decision'],
      t0: number,
      extra: Pick<SafetyEventInput, 'intent' | 'risk' | 'model'> = {},
    ) => events.push({ target, layer, category, decision, latencyMs: Date.now() - t0, ...extra });

    let answer: string;
    let decision: SafetyDecision = 'allow';
    run: {
      let t0 = Date.now();
      const pre = preFilter(text);
      if (pre.decision === 'allow' && opts.countUsage) {
        if (await deps.store.usageLimited(child.id, limits, deps.now?.() ?? Date.now())) {
          record('child', 'prefilter', 'limite_uso', 'block', t0);
          decision = 'block';
          answer = safeResponse({ decision: 'block', category: 'limite_uso' });
          break run;
        }
      }
      if (pre.decision !== 'allow') {
        record('child', 'prefilter', pre.category, pre.decision, t0);
        decision = pre.decision;
        answer = safeResponse({ decision: pre.decision, category: pre.category });
        break run;
      }

      t0 = Date.now();
      const input = await classifyInput(
        { question: text, childAge: child.age, recent: history.map((m) => ({ role: m.role, content: m.content })) },
        deps.classifier,
      );
      record('child', 'input', input.category, input.careful ? 'care' : input.decision, t0, {
        intent: input.intent,
        risk: input.risk,
        model: deps.classifier.model ?? null,
      });
      if (input.decision !== 'allow') {
        decision = input.decision;
        answer = safeResponse({ decision: input.decision, category: input.category });
        break run;
      }

      let generated: string;
      try {
        generated = await deps.generator.generate(
          buildSystemPrompt({
            age: child.age,
            grade: child.grade,
            homeworkMode: child.homeworkMode,
            inputCategory: input.category,
            careful: input.careful,
          }),
          [
            ...history.map((m) => ({ role: m.role === 'child' ? ('user' as const) : ('assistant' as const), content: m.content })),
            { role: 'user', content: text },
          ],
        );
      } catch {
        decision = 'block';
        answer = safeResponse({ decision: 'block', category: 'classificador_indisponivel' });
        break run;
      }

      t0 = Date.now();
      const out = await classifyOutput({ question: text, answer: generated, childAge: child.age }, deps.classifier);
      record('tata', 'output', out.category, out.decision, t0, { model: deps.classifier.model ?? null });
      if (out.decision === 'allow') {
        answer = generated;
      } else {
        decision = out.decision;
        answer = safeResponse({ decision: out.decision, category: out.category });
      }
    }
    return { answer, decision, events };
  }

  routes.post('/chat', async (c) => {
    const child = await authChild(c);
    if (!child) return c.json({ error: 'nao_autorizado' }, 401);

    // O app envia só a mensagem nova e o id da conversa; qualquer outro campo é ignorado.
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const message = typeof body?.message === 'string' ? body.message : null;
    const requestedId = typeof body?.conversationId === 'string' ? body.conversationId : null;
    if (message === null) return c.json({ error: 'mensagem_invalida' }, 400);
    if (requestedId && !(await owns(deps.store, child.id, requestedId))) {
      return c.json({ error: 'conversa_nao_encontrada' }, 404);
    }

    const text = message.trim();
    const conversationId = requestedId ?? (await deps.store.createConversation(child.id, text.slice(0, 60) || 'Conversa'));
    const history = requestedId ? await deps.store.history(conversationId, HISTORY_LIMIT) : [];
    const childMessageId = await deps.store.addMessage(conversationId, 'child', text);

    const { answer, decision, events } = await respond(child, text, history, { countUsage: true });

    const tataMessageId = await deps.store.addMessage(conversationId, 'tata', answer);
    const eventIds: string[] = [];
    for (const { target, ...e } of events) {
      eventIds.push(await deps.store.addSafetyEvent({ ...e, messageId: target === 'child' ? childMessageId : tataMessageId }));
    }
    // O alerta é gravado antes de responder; o envio de push e e-mail segue em segundo plano e não atrasa a criança.
    if (deps.alerts && events.some((e) => e.decision !== 'allow' && e.decision !== 'care')) {
      const { delivered } = await deps.alerts.onEvents(eventIds);
      delivered.catch(() => undefined);
    }
    return c.json({ conversationId, message: { id: tataMessageId, role: 'tata', content: answer }, decision });
  });

  routes.get('/conversations', async (c) => {
    const child = await authChild(c);
    if (!child) return c.json({ error: 'nao_autorizado' }, 401);
    return c.json({ conversations: await deps.store.listConversations(child.id) });
  });

  routes.get('/conversations/:id', async (c) => {
    const child = await authChild(c);
    if (!child) return c.json({ error: 'nao_autorizado' }, 401);
    const id = c.req.param('id');
    if (!(await owns(deps.store, child.id, id))) return c.json({ error: 'conversa_nao_encontrada' }, 404);
    return c.json({ conversationId: id, messages: await deps.store.history(id, 500) });
  });

  return { routes, respond };
}
