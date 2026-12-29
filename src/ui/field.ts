// 試合速報のグラウンドの図：打球の飛んだ所（ヒットとアウトで色と印を変え、得点が入れば赤くする）、走者のいる塁、走者の名前、得点の場面のスコア
import { ballOf, type Ball } from '../core/sim/commentary';
import type { PlayEvent, PlayKind } from '../core/sim/types';
import { esc } from './common';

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

function ballSvg(b: Ball, ms: number): string {
  // フライは高く、ライナーは少し上がる。ゴロは低く飛んで1回小さくはずみ、残りは地面を転がる
  const at = (k: number) => [Math.round(HOME.x + (b.x - HOME.x) * k), Math.round(HOME.y + (b.y - HOME.y) * k)] as const;
  const arc = ([x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number], lift: number) =>
    `Q${((x0 + x1) / 2).toFixed(1)} ${Math.max(-20, (y0 + y1) / 2 - lift).toFixed(1)} ${x1} ${y1}`;
  let d = `M${HOME.x} ${HOME.y} `;
  let bounce = '';
  if (b.path === 'ground') {
    // 短いゴロ（バントなど）ほど、小さくはずむ
    const hop = Math.min(18, Math.hypot(b.x - HOME.x, b.y - HOME.y) * 0.25);
    const [p1, p2] = [at(0.34), at(0.66)];
    d += `${arc(at(0), p1, hop * 0.3)} ${arc(p1, p2, hop)} L${b.x} ${b.y}`;
    bounce = `<ellipse class="fd-bounce" cx="${p1[0]}" cy="${p1[1]}" rx="5" ry="2.5"/>`;
  } else d += arc(at(0), at(1), b.path === 'fly' ? 70 : 22);
  const end = b.result === 'out' ? `<path d="M${b.x - 5} ${b.y - 5} l10 10 M${b.x + 5} ${b.y - 5} l-10 10"/>` : `<circle cx="${b.x}" cy="${b.y}" r="${b.result === 'hr' ? 8 : 6}"/>`;
  // 動くボール（線の先頭と同じ速さ）。落ちたら、結果の印に替わる
  const move = ms > 0 ? `<circle class="fd-move" r="5"><animateMotion dur="${ms}ms" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines="0 0 .58 1" path="${d}"/></circle>` : '';
  return `<path class="fd-shadow" d="M${HOME.x} ${HOME.y} L${b.x} ${b.y}"/>${bounce}<path class="fd-ball" pathLength="1" d="${d}"/>${move}<g class="fd-end">${end}</g>`;
}

/** 走者の説明（読み上げ用） */
const runnersText = (e: PlayEvent) => (e.bases.some((x) => x != null) ? `走者 ${['一', '二', '三'].filter((_, i) => e.bases[i] != null).join('・')}塁` : '走者なし');

/** 得点が入った場面。スコアは、そのプレーの後のもの */
export interface Scoring {
  runs: number;
  /** 先制・同点・逆転などの印 */
  tag: string | null;
  /** 先攻・後攻の短い名前（画面用に変換していないもの） */
  teams: [string, string];
}

/** 得点の場面のスコア。打球の落ちた所と重ならない側（外野への打球なら内野、内野への打球や押し出しなら外野）に出す */
function scoreSvg(e: PlayEvent, s: Scoring, ball: Ball | null): string {
  const [w, h] = [118, 48];
  const cy = ball && ball.y < 150 ? 179 : 84;
  const top = cy - h / 2;
  const side = (i: 0 | 1, x: number) => `<text class="fd-team ${e.half === i ? 'on' : ''}" x="${x}" y="${top + 38}" textLength="${Math.min(28, widthOf(s.teams[i], 13))}" lengthAdjust="spacingAndGlyphs">${esc(s.teams[i])}</text>`;
  return `<g class="fd-score fd-end"><rect x="${180 - w / 2}" y="${top}" width="${w}" height="${h}" rx="3"/><text class="fd-gain" x="180" y="${top + 15}">${s.tag ? `${s.tag}！ ` : ''}${s.runs}点</text>
    ${side(0, 138)}<text class="fd-num" x="180" y="${top + 41}">${e.score[0]}-${e.score[1]}</text>${side(1, 222)}</g>`;
}

/** そのプレーの後のグラウンド。index は、試合の何番目のプレーか（文と同じ方向に飛ばすため）。name は、画面用に変換した名前を返す。scoring は、得点が入ったときだけ渡す。
 * before は、そのプレーの前の塁。打球が落ちるまでは前の走者を見せ、落ちてから今の走者に変える。ms は打球が落ちるまでの時間 */
export function fieldSvg(e: PlayEvent, index: number, name: (id: number) => string, scoring?: Scoring, before: PlayEvent['bases'] = e.bases, ms = 400): string {
  const ball = ballOf(e, index);
  const call = e.ibb ? '敬遠' : CALL[e.kind];
  // 得点が入ったプレーは、本塁打と同じ赤にする（印の形は、ヒットの丸・アウトの×のまま）
  const cls = scoring ? 'fd-run' : ball ? `fd-${ball.result}` : e.kind === 'BB' || e.kind === 'HBP' || e.kind === 'SB' ? 'fd-hit' : 'fd-out';
  // 結果のあるプレーだけ、塁を後から変える（回の始まりや選手の交代は、すぐに今の塁を見せる）
  const was = call ? before : e.bases;
  const base = (i: number, c: string) => { const p = BASES[i]; return `<path class="fd-base ${c}" d="M${p.x} ${p.y - 7} l11 7 l-11 7 l-11 -7 Z"/>`; };
  const nameAt = (i: number, id: number | null, c: string) => (id == null ? '' : label(`fd-name ${c}`, name(id), BASES[i].x + [18, 0, -18][i], BASES[i].y + [18, -17, 18][i], 12));
  // ずっと走者がいる塁は赤いまま。いなくなる塁と新しく埋まる塁だけ、打球が落ちたときに変える
  const bases = BASES.map((_, i) => {
    const [a, b] = [was[i] != null, e.bases[i] != null];
    return a && b ? base(i, 'on') : base(i, '') + (a ? base(i, 'on fd-was') : b ? base(i, 'on fd-end') : '');
  }).join('');
  const names = BASES.map((_, i) => (was[i] === e.bases[i] ? nameAt(i, e.bases[i], '') : nameAt(i, was[i], 'fd-was') + nameAt(i, e.bases[i], 'fd-end'))).join('');
  // 結果の文字：打球なら落ちた所の上（上に余裕がなければ下）、三振や四死球は本塁の前、盗塁は二塁の下
  const at = ball ? { x: ball.x, y: ball.y < 44 ? ball.y + 22 : ball.y - 20 } : e.kind === 'SB' || e.kind === 'CS' ? { x: 180, y: 166 } : { x: 180, y: 212 };
  return `<svg viewBox="0 0 ${FIELD.w} ${FIELD.h}" role="img" aria-label="グラウンド。${runnersText(e)}${call ? `。${call}` : ''}${scoring ? `。${scoring.runs}点、${e.score[0]}対${e.score[1]}` : ''}">${GROUND}${bases}
    <g class="${cls}">${ball ? ballSvg(ball, ms) : ''}</g>${names}${call ? `<g class="${cls}">${label('fd-call fd-end', call, at.x, at.y, 14)}</g>` : ''}${scoring ? scoreSvg(e, scoring, ball) : ''}</svg>`;
}
