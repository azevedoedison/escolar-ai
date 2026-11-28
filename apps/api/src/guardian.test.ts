import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { signToken } from './auth';
import type { GuardianStore } from './guardian-store';
import type { TimelinePage } from '@tata/shared';

const FAM = '11111111-1111-4111-8111-111111111111';
const CHILD = '22222222-2222-4222-8222-222222222222';
const OTHER_CHILD = '33333333-3333-4333-8333-333333333333';
const XSS = '<img src=x onerror=alert(1)>';

const page: TimelinePage = {
  items: [
    { id: 'm1', conversationId: 'c1', conversationTitle: XSS, question: XSS, answer: 'Não posso ajudar.', createdAt: '2026-11-22T12:00:00.000Z', decision: 'block', category: 'drogas', alert: null, alertId: null },
  ],
  nextCursor: null,
};

/** Tokens de teste: `mt` senha confirmada há pouco; `old` sessão longa sem confirmação recente. */
const SESSIONS: Record<string, { guardianId: string; familyId: string; reauthUntil: string | null }> = {
  mt: { guardianId: 'g1', familyId: FAM, reauthUntil: '2026-11-28T20:00:00.000Z' },
  old: { guardianId: 'g1', familyId: FAM, reauthUntil: null },
};

function setup(over: Partial<GuardianStore> = {}) {
  const store: GuardianStore = {
    listChildren: vi.fn(async () => [{ id: CHILD, nickname: 'Ana', grade: '6º ano', avatar: null }]),
    timeline: vi.fn(async (fam, id) => (fam === FAM && id === CHILD ? page : null)),
    logHistoryView: vi.fn(async () => {}),
    ...over,
  };
  const verifyGuardian = vi.fn(async (t: string) => SESSIONS[t] ?? null);
  const app = createApp(undefined, undefined, { store, auth: { verifyGuardian } });
  return { app, store, verifyGuardian };
}
const get = (app: ReturnType<typeof setup>['app'], path: string, token: string | null = 'mt') =>
  app.request(path, { headers: token ? { authorization: `Bearer ${token}` } : {} });

describe('autenticação do painel', () => {
  it('sem token ou com token inválido → 401, sem tocar no banco', async () => {
    const { app, store } = setup();
    expect((await get(app, '/guardian/children', null)).status).toBe(401);
    expect((await get(app, '/guardian/children', 'x')).status).toBe(401);
    expect((await get(app, `/guardian/children/${CHILD}/timeline`, 'x')).status).toBe(401);
    expect(store.listChildren).not.toHaveBeenCalled();
    expect(store.timeline).not.toHaveBeenCalled();
  });
  it('token de criança não abre o painel', async () => {
    const { app } = setup();
    const childToken = signToken({ role: 'child', sub: CHILD, fam: FAM, exp: Math.floor(Date.now() / 1000) + 600 }, 'segredo');
    expect((await get(app, '/guardian/children', childToken)).status).toBe(401);
  });
});

describe('GET /guardian/children', () => {
  it('lista os filhos da família da sessão, sem pedir a senha de novo', async () => {
    const { app, store } = setup();
    // sessão longa sem confirmação recente: a lista de filhos não é ação sensível
    const res = await get(app, '/guardian/children', 'old');
    expect(res.status).toBe(200);
    expect((await res.json()).children).toHaveLength(1);
    expect(store.listChildren).toHaveBeenCalledWith(FAM);
  });
});

describe('GET /guardian/children/:id/timeline', () => {
  it('devolve a página e passa a família da sessão ao banco', async () => {
    const { app, store } = setup();
    const res = await get(app, `/guardian/children/${CHILD}/timeline?blocked=1&q=bala&from=2026-11-01`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(page);
    expect(store.timeline).toHaveBeenCalledWith(FAM, CHILD, {
      filters: { from: '2026-11-01', to: undefined, blocked: true, alerts: false, q: 'bala' },
      limit: 30,
      cursor: null,
    });
  });
  it('ver o histórico sem senha recente → 403 senha_necessaria, sem ler nada', async () => {
    const { app, store } = setup();
    const res = await get(app, `/guardian/children/${CHILD}/timeline`, 'old');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'senha_necessaria' });
    expect(store.timeline).not.toHaveBeenCalled();
    expect(store.logHistoryView).not.toHaveBeenCalled();
  });
  it('registra na auditoria só quando abre o histórico, não a cada página', async () => {
    const { app, store } = setup();
    await get(app, `/guardian/children/${CHILD}/timeline`);
    expect(store.logHistoryView).toHaveBeenCalledWith(FAM, 'g1', CHILD);
    await get(app, `/guardian/children/${CHILD}/timeline?cursor=abc`);
    expect(store.logHistoryView).toHaveBeenCalledTimes(1);
  });
  it('filho de outra família ou inexistente → 404 igual', async () => {
    const { app } = setup();
    const other = await get(app, `/guardian/children/${OTHER_CHILD}/timeline`);
    const bad = await get(app, '/guardian/children/nao-e-uuid/timeline');
    expect(other.status).toBe(404);
    expect(bad.status).toBe(404);
    expect(await other.json()).toEqual(await bad.json());
  });
  it('filtro inválido → 400 sem consultar o banco', async () => {
    const { app, store } = setup();
    for (const qs of ['from=ontem', 'limit=999', 'from=2026-11-22&to=2026-11-01']) {
      expect((await get(app, `/guardian/children/${CHILD}/timeline?${qs}`)).status).toBe(400);
    }
    expect(store.timeline).not.toHaveBeenCalled();
  });

  // Defeito S4 do código antigo: conteúdo da criança virava HTML no painel.
  it('HTML da criança sai como texto literal, em JSON, sem cache e sem sniffing', async () => {
    const { app } = setup();
    const res = await get(app, `/guardian/children/${CHILD}/timeline`);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as TimelinePage;
    expect(body.items[0]!.question).toBe(XSS);
    expect(body.items[0]!.conversationTitle).toBe(XSS);
  });
});

describe('alertas e push (M-32)', () => {
  const store = (over: Partial<import('./alerts-store').AlertStore> = {}): import('./alerts-store').AlertStore => ({
    raise: vi.fn(), recipients: vi.fn(), markSent: vi.fn(), pendingDelivery: vi.fn(),
    list: vi.fn(async () => []),
    setStatus: vi.fn(async (fam: string, id: string) => (fam === FAM && id === 'a1' ? ('seen' as const) : null)),
    savePushToken: vi.fn(async () => {}), removePushToken: vi.fn(async () => {}), dropPushToken: vi.fn(),
    ...over,
  });
  const make = (alerts?: import('./alerts-store').AlertStore) => {
    const gs: GuardianStore = { listChildren: vi.fn(), timeline: vi.fn(), logHistoryView: vi.fn() };
    const auth = { verifyGuardian: vi.fn(async (t: string) => SESSIONS[t] ?? null) };
    return createApp(undefined, undefined, { store: gs, auth, alerts });
  };
  const send = (app: ReturnType<typeof make>, method: string, path: string, body?: unknown, token: string | null = 'old') =>
    app.request(path, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it('exigem login do responsável, sem exigir a senha de novo (não mostram conversa)', async () => {
    const a = store();
    const app = make(a);
    expect((await send(app, 'GET', '/guardian/alerts', undefined, null)).status).toBe(401);
    expect((await send(app, 'POST', '/guardian/alerts/a1', { status: 'seen' }, 'x')).status).toBe(401);
    expect((await send(app, 'GET', '/guardian/alerts')).status).toBe(200);
    expect(a.list).toHaveBeenCalledWith(FAM, undefined);
  });
  it('sem o módulo de alertas as rotas respondem 404', async () => {
    expect((await send(make(), 'GET', '/guardian/alerts')).status).toBe(404);
  });
  it('marcar visto ou resolvido; estado inválido 400; alerta de outra família 404', async () => {
    const a = store();
    const app = make(a);
    const ok = await send(app, 'POST', '/guardian/alerts/a1', { status: 'seen' });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ status: 'seen' });
    expect((await send(app, 'POST', '/guardian/alerts/a1', { status: 'new' })).status).toBe(400);
    expect((await send(app, 'POST', '/guardian/alerts/a1', {})).status).toBe(400);
    expect((await send(app, 'POST', '/guardian/alerts/outro', { status: 'seen' })).status).toBe(404);
  });
  it('filtro de estado inválido 400', async () => {
    expect((await send(make(store()), 'GET', '/guardian/alerts?status=x')).status).toBe(400);
  });
  it('registra o token do Expo do responsável logado e recusa token malformado', async () => {
    const a = store();
    const app = make(a);
    const token = 'ExponentPushToken[abcdefghijklmnop]';
    expect((await send(app, 'POST', '/guardian/push-token', { token, platform: 'android' })).status).toBe(204);
    expect(a.savePushToken).toHaveBeenCalledWith('g1', token, 'android');
    expect((await send(app, 'POST', '/guardian/push-token', { token: 'qualquer', platform: 'android' })).status).toBe(400);
    expect((await send(app, 'POST', '/guardian/push-token', { token, platform: 'web' })).status).toBe(400);
    expect((await send(app, 'DELETE', '/guardian/push-token', { token })).status).toBe(204);
    expect(a.removePushToken).toHaveBeenCalledWith('g1', token);
  });
});
