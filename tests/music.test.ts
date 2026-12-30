import { describe, expect, it } from 'vitest';
import { SONGS, type SongKey } from '../src/config/bgm';
import { SFX } from '../src/config/sfx';
import { freqOf, parseNotes, renderSfx, renderSong, SAMPLE_RATE, songSeconds } from '../src/core/music';

describe('BGM', () => {
  it('音の名前を高さに、文字を音符に直す。長さの合わない小節は断る', () => {
    expect(freqOf('A4')).toBeCloseTo(440);
    expect(freqOf('C4')).toBeCloseTo(261.63, 1);
    expect(freqOf('Bb3')).toBeCloseTo(freqOf('A#3'));
    expect(parseNotes('C4+E4:4 -:12 | G4:16').map((n) => [n.bar, n.at, n.len, n.freqs.length])).toEqual([[0, 0, 4, 2], [1, 0, 16, 1]]);
    expect(() => parseNotes('C4:4 -:8')).toThrow();
    expect(() => freqOf('H4')).toThrow();
  });

  it.each(['home', 'live', 'draft'] as SongKey[])('%s：どのパートも小節の数がそろい、音割れや偏りがなく、つなぎ目が途切れない', (key) => {
    const song = SONGS[key];
    for (const p of song.parts) expect(p.notes.split('|')).toHaveLength(song.bars);
    const work = renderSong(song);
    let r = work.next();
    while (!r.done) r = work.next();
    const { left, right } = r.value;
    expect(left.length / SAMPLE_RATE).toBeCloseTo(songSeconds(song), 2);
    for (const ch of [left, right]) {
      let peak = 0, sum = 0, mean = 0, silent = 0, longest = 0;
      for (const x of ch) { const a = Math.abs(x); if (a > peak) peak = a; sum += x * x; mean += x; silent = a < 0.002 ? silent + 1 : 0; if (silent > longest) longest = silent; }
      expect(peak).toBeLessThan(0.95);
      expect(Math.sqrt(sum / ch.length)).toBeGreaterThan(0.08);
      expect(Math.abs(mean / ch.length)).toBeLessThan(0.005);
      expect(longest / SAMPLE_RATE).toBeLessThan(0.3);
      expect(Math.abs(ch[0] - ch.at(-1)!)).toBeLessThan(0.1);
    }
  });

  it('効果音：どれも短く、音割れせず、始まりと終わりで途切れる音がしない', () => {
    for (const notes of Object.values(SFX)) {
      const wave = renderSfx(notes);
      expect(wave.length / SAMPLE_RATE).toBeLessThan(0.6);
      const peak = wave.reduce((a, x) => Math.max(a, Math.abs(x)), 0);
      expect(peak).toBeGreaterThan(0.1);
      expect(peak).toBeLessThan(0.95);
      expect(Math.abs(wave[0])).toBeLessThan(0.05);
      expect(Math.abs(wave.at(-1)!)).toBeLessThan(0.02);
    }
  });
});
