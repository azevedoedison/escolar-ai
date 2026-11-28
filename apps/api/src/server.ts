import { serve } from '@hono/node-server';
import pg from 'pg';
import { createApp } from './app';
import { createAnthropic } from './anthropic';
import { createPgStore } from './store';
import { createGoogleAuth, googleConfigFromEnv } from './google';
import { createPairingStore } from './pairing-store';
import { createGuardianStore } from './guardian-store';
import { startRetentionJob } from './retention';
import { createAlertStore } from './alerts-store';
import { createAlertService, startAlertSweep } from './alerts';
import { createExpoPush, createResendEmail } from './notify';

// Tudo sensível vem do ambiente: nenhuma chave fica em arquivo.
function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variável de ambiente ausente: ${name}`);
  return v;
}

const model = createAnthropic({ apiKey: need('ANTHROPIC_API_KEY'), model: process.env.TATA_MODEL });
const googleCfg = googleConfigFromEnv(process.env);
const pool = new pg.Pool({ connectionString: need('DATABASE_URL') });
const authStore = createPairingStore(pool);

// Alertas (M-32). Push pelo Expo não precisa de chave (EXPO_ACCESS_TOKEN é opcional). E-mail pelo Resend precisa de
// RESEND_API_KEY e ALERT_EMAIL_FROM; sem eles o e-mail fica desligado e o alerta aparece só no painel e no push.
const alertStore = createAlertStore(pool);
const resendKey = process.env.RESEND_API_KEY;
const emailFrom = process.env.ALERT_EMAIL_FROM;
const alerts = createAlertService({
  store: alertStore,
  push: createExpoPush({ accessToken: process.env.EXPO_ACCESS_TOKEN }),
  email: resendKey && emailFrom ? createResendEmail({ apiKey: resendKey, from: emailFrom }) : null,
  panelUrl: process.env.PANEL_URL,
});
const app = createApp(
  {
    store: createPgStore(pool),
    generator: model,
    classifier: model,
    tokenSecret: need('CHILD_TOKEN_SECRET'),
    alerts,
  },
  { store: authStore, tokenSecret: need('CHILD_TOKEN_SECRET'), google: googleCfg ? createGoogleAuth(googleCfg) : null },
  { store: createGuardianStore(pool), auth: authStore, alerts: alertStore },
);

startRetentionJob(pool);
startAlertSweep(alerts);

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port });
if (!googleCfg) console.log('Login com Google desligado: faltam GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET ou GOOGLE_REDIRECT_URIS.');
if (!resendKey || !emailFrom) console.log('Alertas por e-mail desligados: faltam RESEND_API_KEY ou ALERT_EMAIL_FROM.');
console.log(`API ouvindo na porta ${port}`);
