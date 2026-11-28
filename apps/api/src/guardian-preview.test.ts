import { DEFAULT_SETTINGS } from '@tata/shared';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { createMemoryStore } from './memory-store';
import type { GuardianStore } from './guardian-store';
import type { ChatTurn } from './anthropic';
import type { ChildContext } from './store';

// Prévia "testar como o filho vê": mesmas regras do filho, nada gravado, fora do limite de uso.

const ANA = '22222222-2222-4222-8222-222222222222';
const BETO = '33333333-3333-4333-8333-333333333333';
const ana: ChildContext = { id: ANA, familyId: 'fam-1', age: 11, grade: '6º ano', homeworkMode: true, strictness: 'standard', dailyLimit: null };
const beto: ChildContext = { id: BETO, familyId: 'fam-2', age: 9, grade: null, homeworkMode: false, strictness: 'standard', dailyLimit: null };
const SESSION = { guardianId: 'g1', familyId: 'fam-1', reauthUntil: null }; // sessão longa, sem senha recente

function setup(opts: { input?: string; output?: string; generated?: string } = {}) {
  const mem = createMemoryStore([ana, beto]);
  const usageLimited = vi.spyOn(mem.store, 'usageLimited');
  const turns: { system: string; turns: ChatTurn[] }[] = [];
  const guardianStore: GuardianStore = {
    listChildren: vi.fn(async () => []),
    timeline: vi.fn(async () => ({ items: [], nextCursor: null })),
    logHistoryView: vi.fn(async () => {}),
    getSettings: vi.fn(async () => DEFAULT_SETTINGS),
    saveSettings: vi.fn(async () => {}),
  };
  const app = createApp(
    {
      store: mem.store,
      tokenSecret: 's',
      generator: {
        async generate(system, t) {
          turns.push({ system, turns: t });
          return opts.generated ?? 'A fotossíntese é como a planta faz comida.';
        },
      },
      classifier: {
        model: 'teste',
        async complete({ system }) {
          return system.includes('classifica a mensagem')
            ? (opts.input ?? '{"decisao":"responder","categoria":"nenhuma","intencao":"escolar","sinal_de_risco":"nenhum"}')
            : (opts.output ?? '{"decisao":"allow","categoria":"nenhuma","motivo":"ok"}');
        },
      },
    },
    undefined,
    { store: guardianStore, auth: { verifyGuardian: async (t) => (t === 'ok' ? SESSION : null) } },
  );
  const preview = (child: string, body: unknown, token: string | null = 'ok') =>
    app.request(`/guardian/children/${child}/preview`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  return { mem, turns, usageLimited, preview, app };
}
describe('prévia "testar como o filho vê"', () => {
  it('usa as regras do filho (idade, série, Lição de Casa) e não grava nada', async () => {
    const { mem, turns, usageLimited, preview } = setup();
    const res = await preview(ANA, { message: 'o que é fotossíntese?' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ preview: true, decision: 'allow', message: { role: 'tata', content: 'A fotossíntese é como a planta faz comida.' } });
    // as regras do perfil do filho foram aplicadas
    expect(turns).toHaveLength(1);
    expect(turns[0]!.system).toContain('11');
    expect(turns[0]!.system).toContain('6º ano');
    // nada no histórico dele: sem conversa, sem mensagem, sem evento de segurança
    expect(mem.convs).toHaveLength(0);
    expect(mem.msgs).toHaveLength(0);
    expect(mem.events).toHaveLength(0);
    // e não gasta o limite de uso da criança
    expect(usageLimited).not.toHaveBeenCalled();
  });

  it('as mesmas travas do filho valem: pergunta bloqueada recebe a resposta segura, sem gerar texto', async () => {
    const { turns, preview, mem } = setup({
      input: '{"decisao":"bloquear","categoria":"drogas","intencao":"sensivel","sinal_de_risco":"nenhum"}',
    });
    const res = await preview(ANA, { message: 'como comprar droga?' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.decision).toBe('block');
    expect(turns).toHaveLength(0);
    expect(mem.events).toHaveLength(0); // e não vira alerta para os pais nem entra no histórico
  });

  it('o filtro de resposta também vale na prévia', async () => {
    const { preview, mem } = setup({ output: '{"decisao":"block","categoria":"violencia_armas","motivo":"x"}', generated: 'texto ruim' });
    const body = await (await preview(ANA, { message: 'conta uma história' })).json();
    expect(body.decision).toBe('block');
    expect(JSON.stringify(body)).not.toContain('texto ruim');
    expect(mem.msgs).toHaveLength(0);
  });

  it('aceita o trecho anterior da prévia como contexto (sem guardar no servidor)', async () => {
    const { turns, preview, mem } = setup();
    await preview(ANA, {
      message: 'e o que mais?',
      history: [{ role: 'child', content: 'o que é fotossíntese?' }, { role: 'tata', content: 'A planta faz comida.' }],
    });
    expect(turns[0]!.turns.map((t) => t.content)).toEqual(['o que é fotossíntese?', 'A planta faz comida.', 'e o que mais?']);
    expect(mem.msgs).toHaveLength(0);
  });

  it('filho de outra família ou inexistente → 404, sem gerar nada', async () => {
    const { turns, preview } = setup();
    expect((await preview(BETO, { message: 'oi' })).status).toBe(404);
    expect((await preview('44444444-4444-4444-8444-444444444444', { message: 'oi' })).status).toBe(404);
    expect((await preview('nao-e-uuid', { message: 'oi' })).status).toBe(404);
    expect(turns).toHaveLength(0);
  });

  it('sem sessão de responsável → 401; token de criança não abre', async () => {
    const { preview, turns } = setup();
    expect((await preview(ANA, { message: 'oi' }, null)).status).toBe(401);
    expect((await preview(ANA, { message: 'oi' }, 'qualquer')).status).toBe(401);
    expect(turns).toHaveLength(0);
  });

  it('mensagem e histórico inválidos → 400', async () => {
    const { preview, turns } = setup();
    for (const b of [{}, { message: '' }, { message: '   ' }, { message: 1 }, { message: 'x'.repeat(6001) }, { message: 'oi', history: 'x' }, { message: 'oi', history: [{ role: 'admin', content: 'x' }] }, { message: 'oi', history: Array(21).fill({ role: 'child', content: 'x' }) }]) {
      expect((await preview(ANA, b)).status, JSON.stringify(b).slice(0, 40)).toBe(400);
    }
    expect(turns).toHaveLength(0);
  });

  it('o pai não tem chat de uso livre: /chat continua só para a criança', async () => {
    const { app, mem } = setup();
    for (const token of ['ok', 'sessao-longa']) {
      const res = await app.request('/chat', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ message: 'oi' }) });
      expect(res.status).toBe(401);
    }
    expect(mem.msgs).toHaveLength(0);
  });
});
