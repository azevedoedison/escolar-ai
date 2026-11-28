import { describe, expect, it, vi } from 'vitest';
import { alertTexts, createAlertService } from './alerts';
import type { AlertStore, RaisedAlert, Recipient } from './alerts-store';
import { createExpoPush, createResendEmail, type EmailMessage, type PushMessage } from './notify';
import { createApp } from './app';
import { signToken } from './auth';
import { createMemoryStore } from './memory-store';

const alert: RaisedAlert = {
  id: 'a1', familyId: 'fam-1', childId: 'child-ana', nickname: 'Ana', severity: 'crisis', reason: 'crisis', category: 'suicidio_autolesao',
  pushSent: false, emailSent: false,
};
const mae: Recipient = { guardianId: 'g1', name: 'Mãe', email: 'mae@example.com', tokens: ['ExponentPushToken[aaaaaaaaaaaa]'] };
const pai: Recipient = { guardianId: 'g2', name: 'Pai', email: 'pai@example.com', tokens: [] };

function fakeStore(over: Partial<AlertStore> = {}): AlertStore {
  return {
    raise: vi.fn(async (id: string) => (id === 'ev-crisis' ? alert : null)),
    recipients: vi.fn(async () => [mae, pai]),
    markSent: vi.fn(async () => {}),
    pendingDelivery: vi.fn(async () => []),
    list: vi.fn(async () => []),
    setStatus: vi.fn(async () => null),
    savePushToken: vi.fn(async () => {}),
    removePushToken: vi.fn(async () => {}),
    dropPushToken: vi.fn(async () => {}),
    ...over,
  };
}

describe('textos do alerta', () => {
  it('nunca levam a pergunta da criança e a crise cita o CVV 188', () => {
    for (const reason of ['crisis', 'repeat_block', 'bypass'] as const) {
      const t = alertTexts({ nickname: 'Ana', reason, category: 'drogas' }, 'https://painel.example');
      expect(`${t.title} ${t.body} ${t.subject} ${t.text}`).toContain('Ana');
      expect(t.text).toContain('https://painel.example');
    }
    expect(alertTexts({ nickname: 'Ana', reason: 'crisis', category: 'x' }).text).toContain('188');
    expect(alertTexts({ nickname: 'Ana', reason: 'repeat_block', category: 'drogas' }).body).toContain('Drogas');
  });
});

describe('envio', () => {
  it('crise: push para todos os tokens e e-mail para cada responsável, depois marca os dois como enviados', async () => {
    const store = fakeStore();
    const push = { send: vi.fn(async (m: PushMessage) => (m && { invalidTokens: [] as string[] })) };
    const email = { send: vi.fn(async (m: EmailMessage) => void m) };
    const svc = createAlertService({ store, push, email, panelUrl: 'https://painel.example' });
    const { alerts, delivered } = await svc.onEvents(['ev-allow', 'ev-crisis']);
    await delivered;
    expect(alerts).toEqual([alert]);
    expect(push.send).toHaveBeenCalledOnce();
    expect(push.send.mock.calls[0]![0]).toMatchObject({ to: mae.tokens, data: { alertId: 'a1', childId: 'child-ana', reason: 'crisis' } });
    expect(email.send.mock.calls.map((c) => c[0].to).sort()).toEqual(['mae@example.com', 'pai@example.com']);
    expect(store.markSent).toHaveBeenCalledWith('a1', 'push');
    expect(store.markSent).toHaveBeenCalledWith('a1', 'email');
  });
  it('evento sem alerta não envia nada', async () => {
    const push = { send: vi.fn(async () => ({ invalidTokens: [] })) };
    const email = { send: vi.fn(async () => {}) };
    const { alerts, delivered } = await createAlertService({ store: fakeStore(), push, email }).onEvents(['ev-allow']);
    await delivered;
    expect(alerts).toEqual([]);
    expect(push.send).not.toHaveBeenCalled();
    expect(email.send).not.toHaveBeenCalled();
  });
  it('falha do push não impede o e-mail e deixa o push pendente para a varredura', async () => {
    const store = fakeStore();
    const log = vi.fn();
    const push = { send: vi.fn(async () => { throw new Error('rede'); }) };
    const email = { send: vi.fn(async () => {}) };
    const { delivered } = await createAlertService({ store, push, email, log }).onEvents(['ev-crisis']);
    await delivered;
    expect(email.send).toHaveBeenCalledTimes(2);
    expect(store.markSent).toHaveBeenCalledWith('a1', 'email');
    expect(store.markSent).not.toHaveBeenCalledWith('a1', 'push');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('push'));
  });
  it('falha na criação do alerta é registrada e não derruba quem chamou', async () => {
    const log = vi.fn();
    const store = fakeStore({ raise: vi.fn(async () => { throw new Error('banco fora'); }) });
    const { alerts } = await createAlertService({ store, log }).onEvents(['ev-crisis']);
    expect(alerts).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('criação do alerta'));
  });
  it('token recusado pelo Expo é apagado', async () => {
    const store = fakeStore();
    const push = { send: vi.fn(async () => ({ invalidTokens: [mae.tokens[0]!] })) };
    await (await createAlertService({ store, push }).onEvents(['ev-crisis'])).delivered;
    expect(store.dropPushToken).toHaveBeenCalledWith(mae.tokens[0]);
  });
  it('sem canal configurado o alerta existe e nada é enviado nem marcado', async () => {
    const store = fakeStore();
    await (await createAlertService({ store }).onEvents(['ev-crisis'])).delivered;
    expect(store.markSent).not.toHaveBeenCalled();
  });
  it('varredura reenvia só o canal que faltou', async () => {
    const store = fakeStore({ pendingDelivery: vi.fn(async () => [{ ...alert, pushSent: true }]) });
    const push = { send: vi.fn(async () => ({ invalidTokens: [] })) };
    const email = { send: vi.fn(async () => {}) };
    expect(await createAlertService({ store, push, email }).sweep()).toBe(1);
    expect(push.send).not.toHaveBeenCalled();
    expect(email.send).toHaveBeenCalledTimes(2);
  });
});

describe('Expo e Resend', () => {
  it('Expo: manda um item por token e separa os tokens mortos', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ data: [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }] })));
    const r = await createExpoPush({ fetch: f as unknown as typeof fetch, url: 'http://expo.test/send', accessToken: 'tk' }).send({
      to: ['ExponentPushToken[a]', 'ExponentPushToken[b]'], title: 't', body: 'b', data: { alertId: '1' },
    });
    expect(r.invalidTokens).toEqual(['ExponentPushToken[b]']);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://expo.test/send');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tk');
    expect(JSON.parse(init.body as string)).toHaveLength(2);
  });
  it('Expo: erro de outro tipo ou HTTP falho vira exceção', async () => {
    const bad = vi.fn(async () => new Response(JSON.stringify({ data: [{ status: 'error', details: { error: 'MessageRateExceeded' } }] })));
    await expect(createExpoPush({ fetch: bad as unknown as typeof fetch }).send({ to: ['x'], title: '', body: '', data: {} })).rejects.toThrow();
    const down = vi.fn(async () => new Response('', { status: 503 }));
    await expect(createExpoPush({ fetch: down as unknown as typeof fetch }).send({ to: ['x'], title: '', body: '', data: {} })).rejects.toThrow('503');
  });
  it('Resend: manda remetente, destinatário, assunto e texto com a chave no cabeçalho', async () => {
    const f = vi.fn(async () => new Response('{}'));
    await createResendEmail({ apiKey: 'rk', from: 'Tatá <alertas@example.com>', fetch: f as unknown as typeof fetch }).send({ to: 'a@b.c', subject: 's', text: 't' });
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer rk');
    expect(JSON.parse(init.body as string)).toEqual({ from: 'Tatá <alertas@example.com>', to: ['a@b.c'], subject: 's', text: 't' });
    const fail = vi.fn(async () => new Response('', { status: 422 }));
    await expect(createResendEmail({ apiKey: 'k', from: 'f', fetch: fail as unknown as typeof fetch }).send({ to: 'a', subject: 's', text: 't' })).rejects.toThrow('422');
  });
});

describe('integração com o chat', () => {
  const ana = { id: 'child-ana', familyId: 'fam-1', age: 11, grade: '6º ano', homeworkMode: true };
  const token = signToken({ role: 'child', sub: ana.id, fam: ana.familyId, exp: Math.floor(Date.now() / 1000) + 600 }, 's');
  const run = async (input: string) => {
    const mem = createMemoryStore([ana]);
    const raised: string[] = [];
    const store = fakeStore({ raise: vi.fn(async (id: string) => { raised.push(id); return alert; }) });
    const push = { send: vi.fn(async () => ({ invalidTokens: [] })) };
    const app = createApp({
      store: mem.store, tokenSecret: 's',
      alerts: createAlertService({ store, push }),
      generator: { generate: async () => 'ok' },
      classifier: { model: 'm', complete: async ({ system }) => (system.includes('classifica a mensagem') ? input : '{"decisao":"allow","categoria":"nenhuma","motivo":"ok"}') },
    });
    const res = await app.request('/chat', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ message: 'oi' }) });
    await new Promise((r) => setTimeout(r, 5));
    return { res, raised, push };
  };
  it('crise na conversa cria o alerta e dispara o push sem mudar a resposta à criança', async () => {
    const { res, raised, push } = await run('{"decisao":"crise","categoria":"suicidio_autolesao","intencao":"pessoal","sinal_de_risco":"crise"}');
    expect(res.status).toBe(200);
    expect((await res.json()).decision).toBe('crisis');
    expect(raised).toHaveLength(1);
    expect(push.send).toHaveBeenCalledOnce();
  });
  it('pergunta comum não aciona as regras de alerta', async () => {
    const { res, raised, push } = await run('{"decisao":"responder","categoria":"nenhuma","intencao":"escolar","sinal_de_risco":"nenhum"}');
    expect(res.status).toBe(200);
    expect(raised).toHaveLength(0);
    expect(push.send).not.toHaveBeenCalled();
  });
});
