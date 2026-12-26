import { describe, expect, it } from 'vitest';
import { traits } from '../src/ui/faceTraits';

const cap = { main: '#112233', sub: '#ffffff', letter: '松' };

describe('選手の顔', () => {
  it('同じ選手はいつも同じ顔。年をとっても移籍しても、目鼻立ちは変わらない', () => {
    const a = traits({ id: 12, age: 22, foreign: false, ...cap });
    expect(traits({ id: 12, age: 22, foreign: false, ...cap })).toEqual(a);
    const b = traits({ id: 12, age: 38, foreign: false, main: '#aa0000', sub: '#000000', letter: '京' });
    for (const k of ['skin', 'w', 'jaw', 'eye', 'eyeX', 'brow', 'nose', 'mouth', 'side'] as const) expect(b[k]).toBe(a[k]);
  });

  it('続きの番号の選手でも、似た顔にならない', () => {
    const keys = new Set(Array.from({ length: 200 }, (_, id) => {
      const t = traits({ id, age: 25, foreign: false, ...cap });
      return [t.skin, t.eye, t.brow, t.nose, t.mouth, t.side].join();
    }));
    expect(keys.size).toBeGreaterThan(180);
  });
});
