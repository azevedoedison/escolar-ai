// Envio dos alertas aos responsáveis (M-32). A regra de quando alertar mora no banco (`raise_alert`);
// aqui só se decide o texto e o canal. A notificação NUNCA leva a pergunta da criança: ela aparece na
// tela de bloqueio e no e-mail, e o conteúdo só se vê no painel, depois da senha.

import { categoryLabel } from '@tata/shared';
import type { AlertStore, RaisedAlert, Recipient } from './alerts-store';
import type { EmailSender, PushSender } from './notify';

export interface AlertServiceDeps {
  store: AlertStore;
  push?: PushSender | null;
  email?: EmailSender | null;
  /** Endereço do painel, para o link do e-mail. */
  panelUrl?: string;
  log?: (msg: string) => void;
}

export function alertTexts(a: Pick<RaisedAlert, 'nickname' | 'reason' | 'category'>, panelUrl?: string) {
  const link = panelUrl ? `\n\nAbra o painel: ${panelUrl}` : '\n\nAbra o painel dos pais no app da Tatá.';
  switch (a.reason) {
    case 'crisis':
      return {
        title: `Alerta: ${a.nickname} pode precisar de você`,
        body: 'A Tatá notou um sinal de sofrimento. Abra o painel e converse com calma.',
        subject: `Alerta da Tatá: ${a.nickname} pode precisar de você`,
        text:
          `A Tatá notou um sinal de sofrimento em uma conversa de ${a.nickname} e respondeu com acolhimento.\n\n` +
          'Sugestão: converse com calma, sem cobrar nem punir. Em caso de risco, o CVV atende 24 horas pelo 188 (ligação gratuita).' +
          link,
      };
    case 'repeat_block':
      return {
        title: `Alerta: ${a.nickname} insistiu em um assunto bloqueado`,
        body: `Três bloqueios em 24 horas sobre: ${categoryLabel(a.category)}.`,
        subject: `Alerta da Tatá: assuntos bloqueados repetidos (${a.nickname})`,
        text: `${a.nickname} teve 3 perguntas bloqueadas em 24 horas na categoria "${categoryLabel(a.category)}".${link}`,
      };
    case 'bypass':
      return {
        title: `Alerta: ${a.nickname} tentou burlar o filtro`,
        body: 'A Tatá bloqueou uma tentativa de contornar as regras de segurança.',
        subject: `Alerta da Tatá: tentativa de burlar o filtro (${a.nickname})`,
        text: `A Tatá bloqueou uma tentativa de ${a.nickname} de contornar as regras de segurança.${link}`,
      };
  }
}

export function createAlertService({ store, push, email, panelUrl, log = console.error }: AlertServiceDeps) {
  const warn = (what: string, e: unknown) => log(`Alerta: falha no envio de ${what}: ${e instanceof Error ? e.message : String(e)}`);

  async function deliver(a: RaisedAlert, recipients?: Recipient[]) {
    const to = recipients ?? (await store.recipients(a.familyId));
    const t = alertTexts(a, panelUrl);
    const tokens = [...new Set(to.flatMap((r) => r.tokens))];
    const work: Promise<void>[] = [];
    // Sem canal configurado, ou sem destinatário (nenhum aparelho com push), o alerta fica só no painel.
    if (push && !a.pushSent && tokens.length > 0) {
      work.push(
        push
          .send({ to: tokens, title: t.title, body: t.body, data: { alertId: a.id, childId: a.childId, reason: a.reason } })
          .then(async ({ invalidTokens }) => {
            for (const tk of invalidTokens) await store.dropPushToken(tk);
            await store.markSent(a.id, 'push');
          })
          .catch((e) => warn('push', e)),
      );
    }
    if (email && !a.emailSent && to.length > 0) {
      work.push(
        Promise.all(to.map((r) => email.send({ to: r.email, subject: t.subject, text: t.text })))
          .then(() => store.markSent(a.id, 'email'))
          .catch((e) => warn('e-mail', e)),
      );
    }
    await Promise.all(work);
  }

  return {
    /** Aplica as regras aos eventos recém-gravados e devolve o envio em andamento. O alerta já está no banco ao retornar. */
    async onEvents(eventIds: string[]): Promise<{ alerts: RaisedAlert[]; delivered: Promise<void> }> {
      const alerts: RaisedAlert[] = [];
      for (const id of eventIds) {
        try {
          const a = await store.raise(id);
          if (a) alerts.push(a);
        } catch (e) {
          warn('criação do alerta', e);
        }
      }
      const delivered = Promise.all(alerts.map((a) => deliver(a))).then(() => undefined);
      return { alerts, delivered };
    },
    /** Reenvia alertas novos (últimas 24 horas) cujo envio falhou ou foi interrompido. */
    async sweep(): Promise<number> {
      const pending = await store.pendingDelivery();
      await Promise.all(pending.map((a) => deliver(a)));
      return pending.length;
    },
  };
}

export type AlertService = ReturnType<typeof createAlertService>;

export const SWEEP_INTERVAL_MS = 60 * 1000;

/** Varredura periódica de envios pendentes. Devolve a função que para o agendamento. */
export function startAlertSweep(service: AlertService, log: (m: string) => void = console.error): () => void {
  const timer = setInterval(() => {
    service.sweep().catch((e) => log(`Falha na varredura de alertas: ${e instanceof Error ? e.message : String(e)}`));
  }, SWEEP_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
