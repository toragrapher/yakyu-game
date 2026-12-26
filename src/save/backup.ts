// セーブの控え：枠のセーブをファイルに書き出し、ファイルから戻す
import type { World } from '../core/season/types';
import { upgradeWorld } from '../core/upgrade';
import { loadWorld, SAVE_VERSION, saveLabel, saveWorld } from './db';

const APP_ID = 'yakyu-game';
interface BackupFile { app: string; version: number; savedAt: string; label: string; world: World }

/** 控えの中身（文字）と、ファイル名を作る */
export async function makeBackup(slot: number): Promise<{ name: string; text: string }> {
  const rec = await loadWorld(slot);
  if (!rec) throw new Error('セーブが見つかりません');
  const file: BackupFile = { app: APP_ID, version: SAVE_VERSION, savedAt: rec.savedAt, label: rec.label, world: rec.world };
  const d = new Date();
  const p2 = (n: number) => String(n).padStart(2, '0');
  return { name: `yakyu-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.json`, text: JSON.stringify(file) };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** ファイルの中身を確かめて読む。使えないファイルなら、理由を書いた Error を投げる（今のセーブには触らない） */
export function readBackup(text: string): { label: string; world: World } {
  let f: unknown;
  try { f = JSON.parse(text); } catch { throw new Error('ファイルが壊れているか、このゲームの控えではありません'); }
  if (!isObj(f) || f.app !== APP_ID || typeof f.version !== 'number' || !isObj(f.world)) throw new Error('このゲームの控えではありません');
  if (f.version > SAVE_VERSION) throw new Error('新しい版のアプリで作られた控えです。アプリを最新にしてください');
  const w = f.world as unknown as World;
  const ok = Array.isArray(w.teams) && w.teams.length > 0 && Array.isArray(w.players) && w.players.length > 0 && isObj(w.season) && isObj(w.season.stats) && isObj(w.season.standings)
    && Array.isArray(w.season.schedule?.days) && typeof w.rngState === 'number' && typeof w.season.dayIndex === 'number' && w.teams.some((t) => t.id === w.userTeamId);
  if (!ok) throw new Error('控えの中身が足りません（ファイルが壊れています）');
  try { upgradeWorld(w); return { label: saveLabel(w), world: w }; } catch { throw new Error('控えを今の版に直せませんでした（ファイルが壊れています）'); }
}

export const restoreBackup = (w: World, slot: number): Promise<void> => saveWorld(w, slot);
