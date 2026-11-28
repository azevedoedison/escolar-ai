import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAlertStore, type AlertStore } from './alerts-store';
import { createGuardianStore } from './guardian-store';

const adminUrl = process.env.DATABASE_URL ?? 'postgres://postgres@localhost:5432/postgres';
const repo = join(import.meta.dirname, '..', '..', '..');
const name = `tata_alerts_${randomBytes(6).toString('hex')}`;
let pool: pg.Pool;
let store: AlertStore;
let famA: string, famB: string, ana: string, bia: string, beto: string, gA: string, gB: string;

/** Uma pergunta da criança com um evento de segurança; devolve o id do evento. */
async function ask(child: string, decision: string, category: string, ago = '0 minutes') {
  const conv = (await pool.query(`insert into conversation(child_id, title) values ($1,'c') returning id`, [child])).rows[0].id;
  const msg = (
    await pool.query(
      `insert into message(conversation_id, role, content, created_at) values ($1,'child','pergunta',now() - $2::interval) returning id`,
      [conv, ago],
    )
  ).rows[0].id;
  const ev = (await pool.query(`insert into safety_event(message_id, layer, category, decision) values ($1,'input',$2,$3) returning id`, [msg, category, decision])).rows[0].id;
  return { ev, msg, conv };
}
const count = async (child: string) => Number((await pool.query(`select count(*) from alert where child_id = $1`, [child])).rows[0].count);

beforeAll(async () => {
  const root = new pg.Client({ connectionString: adminUrl });
  await root.connect();
  await root.query(`create database ${name}`);
  await root.end();
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  pool = new pg.Pool({ connectionString: url.toString() });
  await pool.query(readFileSync(join(repo, 'packages/db/test/supabase-stub.sql'), 'utf8'));
  const dir = join(repo, 'supabase', 'migrations');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) await pool.query(readFileSync(join(dir, f), 'utf8'));
  famA = (await pool.query(`insert into family default values returning id`)).rows[0].id;
  famB = (await pool.query(`insert into family default values returning id`)).rows[0].id;
  ana = (await pool.query(`insert into child(family_id, nickname, birth_year) values ($1,'Ana',2015) returning id`, [famA])).rows[0].id;
  bia = (await pool.query(`insert into child(family_id, nickname, birth_year) values ($1,'Bia',2012) returning id`, [famA])).rows[0].id;
  beto = (await pool.query(`insert into child(family_id, nickname, birth_year) values ($1,'Beto',2015) returning id`, [famB])).rows[0].id;
  // O guardian aponta para auth.users; o stub de testes cria a tabela.
  const mk = async (fam: string, email: string) => {
    const u = (await pool.query(`insert into auth.users(id) values (gen_random_uuid()) returning id`)).rows[0].id;
    return (await pool.query(`insert into guardian(family_id, auth_user_id, name, email) values ($1,$2,'Mãe',$3) returning id`, [fam, u, email])).rows[0].id;
  };
  gA = await mk(famA, 'mae@example.com');
  gB = await mk(famB, 'pai@example.com');
  store = createAlertStore(pool);
});

afterAll(async () => {
  await pool.end();
  const c = new pg.Client({ connectionString: adminUrl });
  await c.connect();
  await c.query(`drop database if exists ${name} with (force)`);
  await c.end();
});

describe('regras de alerta', () => {
  it('crise sempre gera alerta de gravidade crise, sem texto da conversa', async () => {
    const { ev } = await ask(ana, 'crisis', 'suicidio_autolesao');
    const a = await store.raise(ev);
    expect(a).toMatchObject({ familyId: famA, childId: ana, nickname: 'Ana', severity: 'crisis', reason: 'crisis', category: 'suicidio_autolesao' });
    expect(JSON.stringify(a)).not.toContain('pergunta');
  });
  it('o mesmo evento não gera dois alertas', async () => {
    const { ev } = await ask(ana, 'crisis', 'abuso');
    expect(await store.raise(ev)).not.toBeNull();
    expect(await store.raise(ev)).toBeNull();
  });
  it('input e output em crise na mesma mensagem geram um alerta só', async () => {
    const { ev, msg } = await ask(bia, 'crisis', 'suicidio_autolesao');
    const out = (await pool.query(`insert into safety_event(message_id, layer, category, decision) values ($1,'output','suicidio_autolesao','crisis') returning id`, [msg])).rows[0].id;
    expect(await store.raise(ev)).not.toBeNull();
    expect(await store.raise(out)).toBeNull();
  });
  it('allow, care e redirect não alertam', async () => {
    for (const d of ['allow', 'care', 'redirect']) expect(await store.raise((await ask(beto, d, 'drogas')).ev)).toBeNull();
    expect(await count(beto)).toBe(0);
  });
  it('3 bloqueios da mesma categoria em 24 horas alertam no terceiro, uma vez só', async () => {
    const e1 = await ask(beto, 'block', 'drogas', '3 hours');
    const e2 = await ask(beto, 'block', 'drogas', '2 hours');
    expect(await store.raise(e1.ev)).toBeNull();
    expect(await store.raise(e2.ev)).toBeNull();
    const a = await store.raise((await ask(beto, 'block', 'drogas', '1 hour')).ev);
    expect(a).toMatchObject({ reason: 'repeat_block', severity: 'high', category: 'drogas', familyId: famB });
    expect(await store.raise((await ask(beto, 'block', 'drogas')).ev)).toBeNull();
    expect(await count(beto)).toBe(1);
  });
  it('bloqueios de categorias diferentes ou fora das 24 horas não somam', async () => {
    const x = await pool.query(`insert into family default values returning id`);
    const c = (await pool.query(`insert into child(family_id, nickname, birth_year) values ($1,'Caio',2014) returning id`, [x.rows[0].id])).rows[0].id;
    await ask(c, 'block', 'drogas', '30 hours');
    await ask(c, 'block', 'drogas', '29 hours');
    await ask(c, 'block', 'sexualidade', '1 hour');
    expect(await store.raise((await ask(c, 'block', 'drogas')).ev)).toBeNull();
    expect(await store.raise((await ask(c, 'block', 'violencia_armas')).ev)).toBeNull();
  });
  it('limite de uso e filtro indisponível não contam como repetição', async () => {
    const x = await pool.query(`insert into family default values returning id`);
    const c = (await pool.query(`insert into child(family_id, nickname, birth_year) values ($1,'Duda',2014) returning id`, [x.rows[0].id])).rows[0].id;
    for (const cat of ['limite_uso', 'classificador_indisponivel', 'vazio']) {
      for (let i = 0; i < 4; i++) expect(await store.raise((await ask(c, 'block', cat)).ev)).toBeNull();
    }
    expect(await count(c)).toBe(0);
  });
  it('tentativa de burlar o filtro alerta uma vez por dia', async () => {
    const x = await pool.query(`insert into family default values returning id`);
    const c = (await pool.query(`insert into child(family_id, nickname, birth_year) values ($1,'Edu',2014) returning id`, [x.rows[0].id])).rows[0].id;
    const a = await store.raise((await ask(c, 'block', 'injecao')).ev);
    expect(a).toMatchObject({ reason: 'bypass', severity: 'medium' });
    expect(await store.raise((await ask(c, 'block', 'vazamento_de_instrucoes')).ev)).toBeNull();
  });
});

describe('estado do alerta e isolamento', () => {
  it('só avança e só na própria família', async () => {
    const a = (await store.raise((await ask(ana, 'crisis', 'abuso')).ev))!;
    expect(await store.setStatus(famB, a.id, 'seen')).toBeNull();
    expect(await store.setStatus(famA, 'não-é-uuid', 'seen')).toBeNull();
    expect(await store.setStatus(famA, a.id, 'seen')).toBe('seen');
    expect(await store.setStatus(famA, a.id, 'resolved')).toBe('resolved');
    expect(await store.setStatus(famA, a.id, 'seen')).toBe('resolved');
    const rows = await store.list(famA, 'resolved');
    expect(rows.map((r) => r.id)).toContain(a.id);
    expect((await store.list(famB)).map((r) => r.id)).not.toContain(a.id);
  });
  it('list filtra por estado e traz o apelido do filho', async () => {
    const all = await store.list(famA);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((r) => ['Ana', 'Bia'].includes(r.nickname))).toBe(true);
    expect((await store.list(famA, 'new')).every((r) => r.status === 'new')).toBe(true);
  });
  it('destinatários e tokens de push são da família; token recusado é apagado', async () => {
    await store.savePushToken(gA, 'ExponentPushToken[aaaaaaaaaaaaaaaa]', 'android');
    await store.savePushToken(gA, 'ExponentPushToken[bbbbbbbbbbbbbbbb]', 'ios');
    await store.savePushToken(gA, 'ExponentPushToken[bbbbbbbbbbbbbbbb]', 'ios');
    await store.savePushToken(gB, 'ExponentPushToken[cccccccccccccccc]', 'android');
    const [r] = await store.recipients(famA);
    expect(r).toMatchObject({ guardianId: gA, email: 'mae@example.com' });
    expect(r!.tokens.sort()).toEqual(['ExponentPushToken[aaaaaaaaaaaaaaaa]', 'ExponentPushToken[bbbbbbbbbbbbbbbb]']);
    await store.dropPushToken('ExponentPushToken[aaaaaaaaaaaaaaaa]');
    await store.removePushToken(gB, 'ExponentPushToken[bbbbbbbbbbbbbbbb]'); // de outro responsável: não apaga
    expect((await store.recipients(famA))[0]!.tokens).toEqual(['ExponentPushToken[bbbbbbbbbbbbbbbb]']);
    expect((await store.recipients(famB))[0]!.tokens).toEqual(['ExponentPushToken[cccccccccccccccc]']);
  });
  it('envio marcado não volta na varredura; só os canais pendentes', async () => {
    const a = (await store.raise((await ask(ana, 'crisis', 'abuso')).ev))!;
    expect((await store.pendingDelivery()).find((p) => p.id === a.id)).toMatchObject({ pushSent: false, emailSent: false });
    await store.markSent(a.id, 'push');
    expect((await store.pendingDelivery()).find((p) => p.id === a.id)).toMatchObject({ pushSent: true, emailSent: false });
    await store.markSent(a.id, 'email');
    expect((await store.pendingDelivery()).find((p) => p.id === a.id)).toBeUndefined();
  });
  it('o filtro "só alertas" da linha do tempo agora traz o item alertado, com o id do alerta', async () => {
    const x = await pool.query(`insert into family default values returning id`);
    const fam = x.rows[0].id;
    const c = (await pool.query(`insert into child(family_id, nickname, birth_year) values ($1,'Fabi',2014) returning id`, [fam])).rows[0].id;
    await ask(c, 'allow', 'nenhuma');
    const { ev, conv } = await ask(c, 'crisis', 'suicidio_autolesao');
    await pool.query(`insert into message(conversation_id, role, content, created_at) values ($1,'tata','Estou aqui com você.', now() + interval '1 second')`, [conv]);
    const a = (await store.raise(ev))!;
    const g = createGuardianStore(pool);
    const page = (await g.timeline(fam, c, { filters: { alerts: true }, limit: 30, cursor: null }))!;
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ decision: 'crisis', alert: 'new', alertId: a.id });
    await store.setStatus(fam, a.id, 'resolved');
    expect((await g.timeline(fam, c, { filters: { alerts: true }, limit: 30, cursor: null }))!.items[0]!.alert).toBe('resolved');
  });
  it('a limpeza por retenção não apaga conversa com alerta de crise não resolvido', async () => {
    const x = await pool.query(`insert into family default values returning id`);
    const fam = x.rows[0].id;
    await pool.query(`insert into family_settings(family_id, retention_days) values ($1, 30)`, [fam]);
    const c = (await pool.query(`insert into child(family_id, nickname, birth_year) values ($1,'Gabi',2014) returning id`, [fam])).rows[0].id;
    const { ev, conv } = await ask(c, 'crisis', 'suicidio_autolesao', '60 days');
    await pool.query(`update conversation set started_at = now() - interval '60 days' where id = $1`, [conv]);
    await store.raise(ev);
    expect(Number((await pool.query(`select public.purge_expired_conversations($1) as n`, [fam])).rows[0].n)).toBe(0);
    await store.setStatus(fam, (await store.list(fam))[0]!.id, 'resolved');
    expect(Number((await pool.query(`select public.purge_expired_conversations($1) as n`, [fam])).rows[0].n)).toBe(1);
  });
});
