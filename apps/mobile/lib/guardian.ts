import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AlertStatus, TimelineFilters, TimelinePage } from '@tata/shared';

const BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';
const KEY = 'tata.guardianModeToken';
/** Login direto do responsável (guardado por lib/api.ts). Vale mais que o do modo Responsável. */
const LOGIN_KEY = 'tata.guardianToken';

export interface GuardianChild {
  id: string;
  nickname: string;
  grade: string | null;
  avatar: string | null;
}

export type GuardianResult<T> =
  | { ok: true; data: T }
  /** `expired`: sessão acabou, entrar de novo. `needsPassword`: ação sensível, pedir a senha de novo. */
  | { ok: false; expired: boolean; needsPassword?: boolean; message: string };

/** Guardado só enquanto o modo Responsável estiver aberto (15 minutos no servidor). */
export const saveGuardianModeToken = (token: string) => AsyncStorage.setItem(KEY, token);
export const clearGuardianModeToken = () => AsyncStorage.removeItem(KEY);

async function request<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<GuardianResult<T>> {
  const token = (await AsyncStorage.getItem(LOGIN_KEY)) ?? (await AsyncStorage.getItem(KEY));
  if (!token) return { ok: false, expired: true, message: 'Entre de novo para ver o painel.' };
  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 401 && path !== '/guardian/reauth') {
      await clearGuardianModeToken();
      await AsyncStorage.removeItem(LOGIN_KEY);
      return { ok: false, expired: true, message: 'A sessão acabou. Entre de novo.' };
    }
    if (res.status === 403) {
      return { ok: false, expired: false, needsPassword: true, message: 'Digite sua senha para continuar.' };
    }
    if (res.status === 401 || res.status === 429) {
      const wrong = res.status === 401;
      return { ok: false, expired: false, message: wrong ? 'Senha incorreta.' : 'Muitas tentativas. Aguarde um pouco.' };
    }
    if (!res.ok) return { ok: false, expired: false, message: 'Não foi possível carregar. Tente de novo.' };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, expired: false, message: 'Sem conexão. Tente de novo.' };
  }
}
const get = <T>(path: string) => request<T>('GET', path);

export type AlertReason = 'crisis' | 'repeat_block' | 'bypass';
export interface GuardianAlert {
  id: string;
  childId: string;
  nickname: string;
  reason: AlertReason;
  category: string;
  status: AlertStatus;
  createdAt: string;
}

/** Alertas da família (M-32), mais recentes primeiro. Só metadados: a conversa fica atrás da senha. */
export const listAlerts = (status?: AlertStatus) => get<{ alerts: GuardianAlert[] }>(`/guardian/alerts${status ? `?status=${status}` : ''}`);

export const setAlertStatus = (alertId: string, status: 'seen' | 'resolved') =>
  request<{ status: AlertStatus }>('POST', `/guardian/alerts/${encodeURIComponent(alertId)}`, { status });

export const sendPushToken = (token: string, platform: 'android' | 'ios') => request<unknown>('POST', '/guardian/push-token', { token, platform });

/** Ver o histórico e excluir pedem a senha de novo; a confirmação vale por 10 minutos. */
export const confirmPassword = (password: string) => request<{ reauthUntil: string }>('POST', '/guardian/reauth', { password });

export interface PreviewTurn {
  role: 'child' | 'tata';
  content: string;
}

/** "Testar como o filho vê": usa as regras do filho, não grava nada no histórico dele. */
export const previewAsChild = (childId: string, message: string, history: PreviewTurn[]) =>
  request<{ message: { content: string }; decision: string }>('POST', `/guardian/children/${encodeURIComponent(childId)}/preview`, {
    message,
    history,
  });

export const listGuardianChildren = () => get<{ children: GuardianChild[] }>('/guardian/children');

export function loadTimeline(childId: string, filters: TimelineFilters, cursor: string | null) {
  const p = new URLSearchParams();
  if (filters.from) p.set('from', filters.from);
  if (filters.to) p.set('to', filters.to);
  if (filters.blocked) p.set('blocked', '1');
  if (filters.alerts) p.set('alerts', '1');
  if (filters.q) p.set('q', filters.q);
  if (cursor) p.set('cursor', cursor);
  return get<TimelinePage>(`/guardian/children/${encodeURIComponent(childId)}/timeline?${p}`);
}
