// Rotas do painel dos pais (M-30, M-31). Só o responsável autenticado (login direto ou modo Responsável) abre estas rotas, e a família
// vem sempre da sessão: um childId de outra família responde 404, igual a um que não existe.

import { Hono, type Context } from 'hono';
import { parseTimelineQuery } from '@tata/shared';
import type { AuthStore } from './pairing-store';
import { isUuid, type GuardianStore } from './guardian-store';
import type { ChildContext } from './store';
import type { AlertStore } from './alerts-store';

/** Prévia "testar como o filho vê": as regras do perfil do filho, sem gravar nada. */
export interface PreviewDeps {
  getChild(childId: string): Promise<ChildContext | null>;
  respond(
    child: ChildContext,
    text: string,
    history: { role: 'child' | 'tata'; content: string }[],
    opts: { countUsage: boolean },
  ): Promise<{ answer: string; decision: string }>;
}

export interface GuardianDeps {
  store: GuardianStore;
  auth: Pick<AuthStore, 'verifyGuardian'>;
  preview?: PreviewDeps;
  /** Alertas (M-32). Ausente: as rotas de alerta e de aparelho para push respondem 404. */
  alerts?: AlertStore;
}

// Token do Expo: ExponentPushToken[...] ou ExpoPushToken[...].
const EXPO_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/;

const PREVIEW_HISTORY_LIMIT = 20;
const PREVIEW_TEXT_MAX = 6000;

function parseHistory(v: unknown): { role: 'child' | 'tata'; content: string }[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > PREVIEW_HISTORY_LIMIT) return null;
  const out: { role: 'child' | 'tata'; content: string }[] = [];
  for (const m of v) {
    const r = m as { role?: unknown; content?: unknown } | null;
    if (!r || (r.role !== 'child' && r.role !== 'tata') || typeof r.content !== 'string' || r.content.length > PREVIEW_TEXT_MAX) return null;
    out.push({ role: r.role, content: r.content });
  }
  return out;
}

export function createGuardianRoutes({ store, auth, preview, alerts }: GuardianDeps) {
  const app = new Hono();

  // Dados de crianças: nunca em cache e nunca reinterpretados como outro tipo de conteúdo.
  app.use('/guardian/*', async (c, next) => {
    await next();
    c.header('cache-control', 'no-store');
    c.header('x-content-type-options', 'nosniff');
  });

  async function guardian(c: Context) {
    const h = c.req.header('authorization') ?? '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    return token ? auth.verifyGuardian(token) : null;
  }

  app.get('/guardian/children', async (c) => {
    const g = await guardian(c);
    if (!g) return c.json({ error: 'nao_autorizado' }, 401);
    return c.json({ children: await store.listChildren(g.familyId) });
  });

  app.get('/guardian/children/:childId/timeline', async (c) => {
    const g = await guardian(c);
    if (!g) return c.json({ error: 'nao_autorizado' }, 401);
    // Ver o histórico do chat do filho é ação sensível: pede a senha de novo (POST /guardian/reauth).
    if (!g.reauthUntil) return c.json({ error: 'senha_necessaria' }, 403);
    const childId = c.req.param('childId');
    if (!isUuid(childId)) return c.json({ error: 'filho_nao_encontrado' }, 404);
    const query = parseTimelineQuery((k) => c.req.query(k));
    if (!query) return c.json({ error: 'filtro_invalido' }, 400);
    const page = await store.timeline(g.familyId, childId, query);
    if (!page) return c.json({ error: 'filho_nao_encontrado' }, 404);
    if (!query.cursor) await store.logHistoryView(g.familyId, g.guardianId, childId);
    return c.json(page);
  });

  // O pai não tem chat de uso livre. Só a prévia: a pergunta passa pelas regras do filho (idade, série, Lição de
  // Casa, filtros), não entra no histórico dele, não gera alerta e não conta no limite de uso.
  app.post('/guardian/children/:childId/preview', async (c) => {
    const g = await guardian(c);
    if (!g) return c.json({ error: 'nao_autorizado' }, 401);
    if (!preview) return c.json({ error: 'indisponivel' }, 404);
    const childId = c.req.param('childId');
    const child = isUuid(childId) ? await preview.getChild(childId) : null;
    if (!child || child.familyId !== g.familyId) return c.json({ error: 'filho_nao_encontrado' }, 404);
    const body = (await c.req.json().catch(() => null)) as { message?: unknown; history?: unknown } | null;
    const text = typeof body?.message === 'string' ? body.message.trim() : '';
    const history = parseHistory(body?.history);
    if (!text || text.length > PREVIEW_TEXT_MAX || !history) return c.json({ error: 'mensagem_invalida' }, 400);
    const { answer, decision } = await preview.respond(child, text, history, { countUsage: false });
    return c.json({ preview: true, message: { role: 'tata', content: answer }, decision });
  });

  // Alertas da família (M-32). Só metadados: nada do conteúdo da conversa, então não pede a senha de novo.
  app.get('/guardian/alerts', async (c) => {
    const g = await guardian(c);
    if (!g) return c.json({ error: 'nao_autorizado' }, 401);
    if (!alerts) return c.json({ error: 'indisponivel' }, 404);
    const s = c.req.query('status');
    if (s !== undefined && s !== 'new' && s !== 'seen' && s !== 'resolved') return c.json({ error: 'filtro_invalido' }, 400);
    return c.json({ alerts: await alerts.list(g.familyId, s) });
  });

  // Marcar como visto ou resolvido. Alerta de outra família responde 404, igual a um que não existe.
  app.post('/guardian/alerts/:alertId', async (c) => {
    const g = await guardian(c);
    if (!g) return c.json({ error: 'nao_autorizado' }, 401);
    if (!alerts) return c.json({ error: 'indisponivel' }, 404);
    const body = (await c.req.json().catch(() => null)) as { status?: unknown } | null;
    if (body?.status !== 'seen' && body?.status !== 'resolved') return c.json({ error: 'estado_invalido' }, 400);
    const status = await alerts.setStatus(g.familyId, c.req.param('alertId'), body.status);
    if (!status) return c.json({ error: 'alerta_nao_encontrado' }, 404);
    return c.json({ status });
  });

  // Aparelho do responsável que recebe push.
  app.post('/guardian/push-token', async (c) => {
    const g = await guardian(c);
    if (!g) return c.json({ error: 'nao_autorizado' }, 401);
    if (!alerts) return c.json({ error: 'indisponivel' }, 404);
    const b = (await c.req.json().catch(() => null)) as { token?: unknown; platform?: unknown } | null;
    if (typeof b?.token !== 'string' || !EXPO_TOKEN.test(b.token) || (b.platform !== 'android' && b.platform !== 'ios')) {
      return c.json({ error: 'token_invalido' }, 400);
    }
    await alerts.savePushToken(g.guardianId, b.token, b.platform);
    return c.body(null, 204);
  });

  app.delete('/guardian/push-token', async (c) => {
    const g = await guardian(c);
    if (!g) return c.json({ error: 'nao_autorizado' }, 401);
    if (!alerts) return c.json({ error: 'indisponivel' }, 404);
    const b = (await c.req.json().catch(() => null)) as { token?: unknown } | null;
    if (typeof b?.token !== 'string') return c.json({ error: 'token_invalido' }, 400);
    await alerts.removePushToken(g.guardianId, b.token);
    return c.body(null, 204);
  });

  return app;
}
