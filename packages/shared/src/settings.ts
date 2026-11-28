// Configurações da família no painel dos pais (M-33). Os pais escolhem o rigor geral, a Lição de Casa e o limite diário.
// As categorias da política (sexualidade, drogas, violência...) continuam sendo do app: aqui não há ajuste por categoria.

export const STRICTNESS = ['standard', 'strict'] as const;
export type Strictness = (typeof STRICTNESS)[number];

/** Mensagens por dia quando os pais não definem limite. Também é o teto que os pais podem escolher. */
export const DAILY_LIMIT_DEFAULT = 200;
export const DAILY_LIMIT_MIN = 1;

export interface FamilySettings {
  strictness: Strictness;
  homeworkMode: boolean;
  /** Mensagens por dia, por criança. null = padrão do app (DAILY_LIMIT_DEFAULT). */
  dailyLimit: number | null;
}

export const DEFAULT_SETTINGS: FamilySettings = { strictness: 'standard', homeworkMode: true, dailyLimit: null };

/** Valida o corpo de PUT /guardian/settings. Campos fora do contrato ou inválidos → null. */
export function parseSettings(body: unknown): FamilySettings | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (Object.keys(b).some((k) => !['strictness', 'homeworkMode', 'dailyLimit'].includes(k))) return null;
  if (!(STRICTNESS as readonly unknown[]).includes(b.strictness)) return null;
  if (typeof b.homeworkMode !== 'boolean') return null;
  const limit = b.dailyLimit;
  if (limit !== null && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < DAILY_LIMIT_MIN || limit > DAILY_LIMIT_DEFAULT)) {
    return null;
  }
  return { strictness: b.strictness as Strictness, homeworkMode: b.homeworkMode, dailyLimit: limit ?? null };
}
