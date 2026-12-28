// 試合速報のグラウンドの図：打球の飛んだ所（ヒットとアウトで色と印を変える）、走者のいる塁、走者の名前
import { ballOf, type Ball } from '../core/sim/commentary';
import type { PlayEvent, PlayKind } from '../core/sim/types';

/** 図の大きさ（commentary.ts の打球の場所も、この座標で書いてある） */
export const FIELD = { w: 360, h: 262 };
const HOME = { x: 180, y: 236 };
const BASES = [{ x: 252, y: 184 }, { x: 180, y: 140 }, { x: 108, y: 184 }] as const;
const FENCE = 'M22 122 C52 66 112 40 180 40 S308 66 338 122';

/** 図の中に出す短い結果 */
const CALL: Partial<Record<PlayKind, string>> = {
  S: 'ヒット', D: '二塁打', T: '三塁打', HR: 'ホームラン', E: 'エラー', GO: 'アウト', FO: 'アウト', GDP: '併殺', SF: '犠牲フライ',
  SH: '送りバント', BF: 'バント失敗', K: '三振', BB: '四球', HBP: '死球', SB: '盗塁成功', CS: '盗塁失敗',
};

/** 変わらない部分（芝・土・ライン・フェンス） */
const GROUND = `
  <path d="M10 118 C42 54 108 28 180 28 S318 54 350 118 L338 122 C308 66 248 40 180 40 S52 66 22 122 Z" fill="#0d4a22"/>
  <path d="M10 118 C42 54 108 28 180 28 S318 54 350 118" fill="none" stroke="#ffd23f" stroke-width="2"/>
  <path d="${FENCE} L350 128 L350 140 L206 252 Q180 268 154 252 L10 140 L10 128 Z" fill="#b98f62"/>
  <path d="M30 124 C58 74 116 49 180 49 S302 74 330 124 L276 164 C262 128 222 112 180 112 S98 128 84 164 Z" fill="#3f8f3f"/>
  <path d="M30 124 C58 74 116 49 180 49 S302 74 330 124 L306 142 C284 98 234 82 180 82 S76 98 54 142 Z" fill="#479a46"/>
  <path d="M180 149 L238 184 L180 226 L122 184 Z" fill="#3f8f3f"/>
  <path d="M24 134 L152 230 L146 238 L18 142 Z M336 134 L208 230 L214 238 L342 142 Z" fill="#3a7d3a"/>
  <path d="M22 122 L180 236 L338 122" fill="none" stroke="#fff" stroke-width="1.5" opacity=".85"/>
  <ellipse cx="180" cy="190" rx="13" ry="8" fill="#b98f62"/><rect x="175" y="188.5" width="10" height="2.5" fill="#fff"/>
  <ellipse cx="180" cy="236" rx="22" ry="14" fill="#b98f62"/>
  <path d="M174 231 h12 v5 l-6 5 l-6 -5 Z" fill="#fff"/>`;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** 文字の幅の目安（全角は1字分、半角は0.6字分） */
const widthOf = (t: string, size: number) => [...t].reduce((n, c) => n + (c.charCodeAt(0) < 256 ? 0.6 : 1), 0) * size;

function label(cls: string, text: string, x: number, y: number, size: number, raw = text): string {
  const w = widthOf(raw, size) + 10;
  const h = size + 7;
  const cx = clamp(x, w / 2 + 2, FIELD.w - w / 2 - 2);
  const cy = clamp(y, h / 2 + 2, FIELD.h - h / 2 - 2);
  return `<g class="${cls}"><rect x="${(cx - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h}"/><text x="${cx.toFixed(1)}" y="${(cy + size * 0.36).toFixed(1)}">${text}</text></g>`;
}

function ballSvg(b: Ball): string {
  // フライは高く、ライナーは少し上がり、ゴロはまっすぐ転がる
  const lift = b.path === 'fly' ? 70 : b.path === 'line' ? 22 : 0;
  const mx = (HOME.x + b.x) / 2;
  const my = Math.max(-20, (HOME.y + b.y) / 2 - lift);
  const d = lift ? `M${HOME.x} ${HOME.y} Q${mx} ${my} ${b.x} ${b.y}` : `M${HOME.x} ${HOME.y} L${b.x} ${b.y}`;
  const end = b.result === 'out' ? `<path d="M${b.x - 5} ${b.y - 5} l10 10 M${b.x + 5} ${b.y - 5} l-10 10"/>` : `<circle cx="${b.x}" cy="${b.y}" r="${b.result === 'hr' ? 8 : 6}"/>`;
  return `${lift ? `<path class="fd-shadow" d="M${HOME.x} ${HOME.y} L${b.x} ${b.y}"/>` : ''}<path class="fd-ball" pathLength="1" d="${d}"/><g class="fd-end">${end}</g>`;
}

/** 走者の説明（読み上げ用） */
const runnersText = (e: PlayEvent) => (e.bases.some((x) => x != null) ? `走者 ${['一', '二', '三'].filter((_, i) => e.bases[i] != null).join('・')}塁` : '走者なし');

/** そのプレーの後のグラウンド。index は、試合の何番目のプレーか（文と同じ方向に飛ばすため）。name は、画面用に変換した名前を返す */
export function fieldSvg(e: PlayEvent, index: number, name: (id: number) => string): string {
  const ball = ballOf(e, index);
  const call = CALL[e.kind];
  const cls = ball ? `fd-${ball.result}` : e.kind === 'BB' || e.kind === 'HBP' || e.kind === 'SB' ? 'fd-hit' : 'fd-out';
  const bases = BASES.map((p, i) => `<path class="fd-base ${e.bases[i] != null ? 'on' : ''}" d="M${p.x} ${p.y - 7} l11 7 l-11 7 l-11 -7 Z"/>`).join('');
  const names = BASES.map((p, i) => { const id = e.bases[i]; return id == null ? '' : label('fd-name', name(id), p.x + [18, 0, -18][i], p.y + [18, -17, 18][i], 12); }).join('');
  // 結果の文字：打球なら落ちた所の上（上に余裕がなければ下）、三振や四死球は本塁の前、盗塁は二塁の下
  const at = ball ? { x: ball.x, y: ball.y < 44 ? ball.y + 22 : ball.y - 20 } : e.kind === 'SB' || e.kind === 'CS' ? { x: 180, y: 166 } : { x: 180, y: 212 };
  return `<svg viewBox="0 0 ${FIELD.w} ${FIELD.h}" role="img" aria-label="グラウンド。${runnersText(e)}${call ? `。${call}` : ''}">${GROUND}${bases}
    <g class="${cls}">${ball ? ballSvg(ball) : ''}</g>${names}${call ? `<g class="${cls}">${label('fd-call fd-end', call, at.x, at.y, 14)}</g>` : ''}</svg>`;
}
