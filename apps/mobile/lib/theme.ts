/** Tema escuro com degradê roxo para rosa (mesma direção visual do Escolar AI). */
export const colors = {
  bg: '#0b0b12',
  card: '#15151f',
  cardBorder: '#262634',
  input: '#10101a',
  text: '#f5f5fa',
  muted: '#9b9bb4',
  purple: '#8b5cf6',
  pink: '#ec4899',
  danger: '#f87171',
  dangerBg: '#2a1418',
  dangerBorder: '#5b2530',
  ok: '#34d399',
  warnBg: '#2a2312',
  warnText: '#fbbf24',
} as const;

/** Degradê dos botões e dos balões da criança. */
export const gradient = [colors.purple, colors.pink] as const;

export const radius = { sm: 10, md: 14, lg: 20 } as const;
