// Canais de envio dos alertas: push pelo Expo e e-mail pelo Resend. Cada um é uma interface pequena,
// para o teste usar um servidor de mentira e a API nunca depender de rede nos testes.

export interface PushMessage {
  to: string[];
  title: string;
  body: string;
  data: Record<string, string>;
}

export interface PushSender {
  /** Devolve os tokens que o Expo recusou de vez (aparelho desinstalado), para serem apagados. */
  send(m: PushMessage): Promise<{ invalidTokens: string[] }>;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailSender {
  send(m: EmailMessage): Promise<void>;
}

type Fetch = typeof fetch;

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
export const RESEND_URL = 'https://api.resend.com/emails';

export function createExpoPush(opts: { accessToken?: string; url?: string; fetch?: Fetch } = {}): PushSender {
  const f = opts.fetch ?? fetch;
  return {
    async send(m) {
      if (m.to.length === 0) return { invalidTokens: [] };
      const res = await f(opts.url ?? EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(opts.accessToken ? { authorization: `Bearer ${opts.accessToken}` } : {}),
        },
        body: JSON.stringify(
          m.to.map((to) => ({ to, title: m.title, body: m.body, data: m.data, sound: 'default', priority: 'high', channelId: 'alerts' })),
        ),
      });
      if (!res.ok) throw new Error(`Expo push respondeu ${res.status}`);
      const json = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      const invalidTokens: string[] = [];
      let failed = 0;
      (json.data ?? []).forEach((t, i) => {
        if (t.status === 'ok') return;
        failed++;
        if (t.details?.error === 'DeviceNotRegistered' && m.to[i]) invalidTokens.push(m.to[i]!);
      });
      if (failed > invalidTokens.length) throw new Error('Expo push recusou o envio');
      return { invalidTokens };
    },
  };
}

export function createResendEmail(opts: { apiKey: string; from: string; url?: string; fetch?: Fetch }): EmailSender {
  const f = opts.fetch ?? fetch;
  return {
    async send(m) {
      const res = await f(opts.url ?? RESEND_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${opts.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: opts.from, to: [m.to], subject: m.subject, text: m.text }),
      });
      if (!res.ok) throw new Error(`Resend respondeu ${res.status}`);
    },
  };
}
