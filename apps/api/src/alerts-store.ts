// Alertas do painel dos pais (M-32): criação pelas regras do banco, envio e estado.

import type pg from 'pg';
import type { AlertStatus } from '@tata/shared';

export type AlertReason = 'crisis' | 'repeat_block' | 'bypass';

export interface RaisedAlert {
  id: string;
  familyId: string;
  childId: string;
  nickname: string;
  severity: 'low' | 'medium' | 'high' | 'crisis';
  reason: AlertReason;
  category: string;
  /** Canais já enviados; a varredura não repete o que já saiu. */
  pushSent: boolean;
  emailSent: boolean;
}

export interface AlertSummary extends RaisedAlert {
  status: AlertStatus;
  createdAt: string;
}

export interface Recipient {
  guardianId: string;
  name: string;
  email: string;
  tokens: string[];
}

export interface AlertStore {
  /** Aplica as regras de alerta a um evento de segurança. null se o evento não gera alerta. */
  raise(safetyEventId: string): Promise<RaisedAlert | null>;
  recipients(familyId: string): Promise<Recipient[]>;
  markSent(alertId: string, channel: 'push' | 'email'): Promise<void>;
  /** Alertas novos, recentes, com algum canal ainda não enviado. */
  pendingDelivery(): Promise<RaisedAlert[]>;
  list(familyId: string, status?: AlertStatus): Promise<AlertSummary[]>;
  /** Só avança (new → seen → resolved). null se o alerta não é da família. */
  setStatus(familyId: string, alertId: string, status: 'seen' | 'resolved'): Promise<AlertStatus | null>;
  savePushToken(guardianId: string, token: string, platform: 'android' | 'ios'): Promise<void>;
  removePushToken(guardianId: string, token: string): Promise<void>;
  /** Remove token recusado pelo Expo (aparelho desinstalado). */
  dropPushToken(token: string): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (d: Date | string) => new Date(d).toISOString();

export function createAlertStore(pool: pg.Pool): AlertStore {
  const toRaised = (r: Record<string, string>): RaisedAlert => ({
    id: r.alert_id ?? r.id!,
    familyId: r.family_id!,
    childId: r.child_id!,
    nickname: r.nickname!,
    severity: r.severity as RaisedAlert['severity'],
    reason: r.reason as AlertReason,
    category: r.category!,
    pushSent: Boolean(r.push_sent_at),
    emailSent: Boolean(r.email_sent_at),
  });
  return {
    async raise(safetyEventId) {
      const { rows } = await pool.query('select * from public.raise_alert($1)', [safetyEventId]);
      return rows[0] ? toRaised(rows[0]) : null;
    },
    async recipients(familyId) {
      const { rows } = await pool.query(
        `select g.id, g.name, g.email, coalesce(array_agg(t.token) filter (where t.token is not null), '{}') as tokens
           from public.guardian g left join public.push_token t on t.guardian_id = g.id
          where g.family_id = $1 group by g.id`,
        [familyId],
      );
      return rows.map((r) => ({ guardianId: r.id, name: r.name, email: r.email, tokens: r.tokens }));
    },
    async markSent(alertId, channel) {
      const col = channel === 'push' ? 'push_sent_at' : 'email_sent_at';
      await pool.query(`update public.alert set ${col} = now() where id = $1`, [alertId]);
    },
    async pendingDelivery() {
      const { rows } = await pool.query(
        `select a.id, a.family_id, a.child_id, c.nickname, a.severity, a.reason, a.category, a.push_sent_at, a.email_sent_at
           from public.alert a join public.child c on c.id = a.child_id
          where a.status = 'new' and a.created_at > now() - interval '24 hours'
            and a.reason is not null and (a.push_sent_at is null or a.email_sent_at is null)
          order by a.created_at limit 50`,
      );
      return rows.map(toRaised);
    },
    async list(familyId, status) {
      const { rows } = await pool.query(
        `select a.id, a.family_id, a.child_id, c.nickname, a.severity, a.reason, a.category, a.status, a.created_at, a.push_sent_at, a.email_sent_at
           from public.alert a join public.child c on c.id = a.child_id
          where a.family_id = $1 and a.reason is not null and ($2::text is null or a.status = $2)
          order by a.created_at desc, a.id desc limit 100`,
        [familyId, status ?? null],
      );
      return rows.map((r) => ({ ...toRaised(r), status: r.status as AlertStatus, createdAt: iso(r.created_at) }));
    },
    async setStatus(familyId, alertId, status) {
      if (!UUID.test(alertId)) return null;
      const { rows } = await pool.query(
        `update public.alert set status = $3
          where id = $1 and family_id = $2 and (status = 'new' or (status = 'seen' and $3 = 'resolved'))
          returning status`,
        [alertId, familyId, status],
      );
      if (rows[0]) return rows[0].status;
      // Sem mudança: já estava nesse estado (ou além dele), ou não é da família.
      const cur = await pool.query(`select status from public.alert where id = $1 and family_id = $2`, [alertId, familyId]);
      return cur.rows[0]?.status ?? null;
    },
    async savePushToken(guardianId, token, platform) {
      await pool.query(
        `insert into public.push_token(guardian_id, token, platform) values ($1, $2, $3)
         on conflict (token) do update set guardian_id = excluded.guardian_id, platform = excluded.platform`,
        [guardianId, token, platform],
      );
    },
    async removePushToken(guardianId, token) {
      await pool.query(`delete from public.push_token where guardian_id = $1 and token = $2`, [guardianId, token]);
    },
    async dropPushToken(token) {
      await pool.query(`delete from public.push_token where token = $1`, [token]);
    },
  };
}
