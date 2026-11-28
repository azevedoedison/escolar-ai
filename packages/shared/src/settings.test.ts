import { describe, expect, it } from 'vitest';
import { parseSettings } from './settings';

const ok = { strictness: 'strict', homeworkMode: false, dailyLimit: 30 };

describe('parseSettings', () => {
  it('aceita configuração válida e o limite nulo', () => {
    expect(parseSettings(ok)).toEqual(ok);
    expect(parseSettings({ ...ok, dailyLimit: null })).toEqual({ ...ok, dailyLimit: null });
  });
  it('recusa rigor desconhecido, tipos errados e campos extras (inclusive ajuste por categoria)', () => {
    expect(parseSettings({ ...ok, strictness: 'relaxed' })).toBeNull();
    expect(parseSettings({ ...ok, homeworkMode: 'sim' })).toBeNull();
    expect(parseSettings({ ...ok, categoryPolicy: { drogas: 'open' } })).toBeNull();
    expect(parseSettings(null)).toBeNull();
    expect(parseSettings([ok])).toBeNull();
  });
  it('limite: inteiro de 1 a 200', () => {
    for (const bad of [0, -1, 201, 1.5, '30', NaN, undefined]) expect(parseSettings({ ...ok, dailyLimit: bad })).toBeNull();
    expect(parseSettings({ ...ok, dailyLimit: 1 })?.dailyLimit).toBe(1);
    expect(parseSettings({ ...ok, dailyLimit: 200 })?.dailyLimit).toBe(200);
  });
});
