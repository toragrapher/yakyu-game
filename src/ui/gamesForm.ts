// 試合数を決める欄：1カードの試合数と交流戦を選ぶと、1年の試合数と期間が出る（球団設立と、オフの「順位表」で共用）
import { LEAGUE_NAMES, MAX_GAMES_PER_CARD, PAIR_MIN, type InterleagueMode, type InterleaguePer } from '../config/league';
import { DIVISION_EXTRA } from '../config/postseason';
import { slotsFor } from '../core/season/divisions';
import { INTERLEAGUE_CHOICES, pairGames, pairOptions, seasonDates, seasonPlan } from '../core/schedule/plan';
import type { LeagueConfig } from '../core/types';

const md = (iso: string) => `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;
const opt = (v: string | number, label: string, on: boolean) => `<option value="${v}" ${on ? 'selected' : ''}>${label}</option>`;

/** 1年の試合数の説明（両リーグ同じ試合数。足し方がリーグで違えば、分けて書く） */
export function gamesText(c: LeagueConfig): string {
  const p = seasonPlan(c);
  const line = (lg: 0 | 1) => [`${p.pair}試合×${c.teamCounts[lg] - 1}球団`, ...(p.per ? [`交流戦${p.per}試合×${c.teamCounts[1 - lg]}球団`] : []),
    ...(p.division[lg] ? [`同じ地区の相手${DIVISION_EXTRA.games}試合`] : []), ...(p.more[lg] ? [`そろえる分${p.more[lg] * MAX_GAMES_PER_CARD}試合`] : [])].join('＋');
  const [a, b] = [line(0), line(1)];
  return `<p class="gm-line"><b>1球団 ${p.games}試合</b>（両リーグ同じ）<br><span class="small">${a === b ? a : `${LEAGUE_NAMES[0]}：${a}<br>${LEAGUE_NAMES[1]}：${b}`}</span></p>`;
}

export function gamesFields(c: LeagueConfig, year: number): string {
  const p = seasonPlan(c);
  const d = seasonDates(c, year);
  const options = pairOptions(c);
  const modes: [InterleagueMode, string][] = [['period', '決まった時期に集中'], ['spread', '1年を通して少しずつ']];
  const notes = [
    '3月から9月に入る組み合わせだけを選べます。',
    ...(p.per === 3 ? ['交流戦の3試合は、どちらか片方の球場で行い、毎年入れ替わります。'] : p.per === 6 ? ['交流戦の6試合は、両方の球場で3試合ずつです。'] : []),
    ...(options.every((g) => g < PAIR_MIN) ? [`球団数が多く${PAIR_MIN}試合では入りきらないので、${options.join('試合・')}試合から選びます。`] : []),
    ...(p.more.some((x) => x) ? ['「そろえる分」は、両リーグの試合数を同じにするために、同じリーグの相手と増やす試合です。'] : []),
    ...(c.postseason.format === 'wild' && !p.division.some((x) => x) && c.teamCounts.some((n) => slotsFor(n).divisions > 1) ? ['期間に余裕がないため、同じ地区の相手との試合は増えません。'] : []),
  ];
  return `<label class="gm-row"><span>1カードの最低の試合数<br><small>同じリーグの相手1球団と</small></span><select id="gm-pair">${options.map((g) => opt(g, `${g}試合`, g === p.pair)).join('')}</select></label>
    <label class="gm-row"><span>交流戦<br><small>相手リーグの1球団と</small></span><select id="gm-per">${INTERLEAGUE_CHOICES.map((v) => opt(v, { 0: 'なし', 3: '3試合', 6: '6試合' }[v], v === p.per)).join('')}</select></label>
    ${p.per ? `<label class="gm-row"><span>交流戦の時期</span><select id="gm-mode">${modes.map(([v, l]) => opt(v, l, v === c.interleague.mode)).join('')}</select></label>` : ''}
    <div class="gm-sum">${gamesText(c)}<p class="small">開幕 ${md(d.from)}ごろ 〜 最後の試合 ${md(d.to)}ごろ（${year}年の場合）</p></div>
    <p class="muted small">${notes.join('')}</p>`;
}

/** 欄の内容を設定に入れる */
export function readGames(el: HTMLElement, c: LeagueConfig): void {
  const v = (id: string) => el.querySelector<HTMLSelectElement>(`#gm-${id}`)?.value;
  if (v('per') == null) return;
  const per = Number(v('per')) as InterleaguePer;
  c.interleague = { ...c.interleague, per, mode: per === 0 ? 'none' : ((v('mode') ?? (c.interleague.mode === 'none' ? 'period' : c.interleague.mode)) as InterleagueMode) };
  c.pair = Number(v('pair'));
  c.games = null;
}

/** 選んだ内容を、入る組み合わせにそろえる（交流戦を増やして入らなくなったときは、1カードの試合数を減らす） */
export function fitGames(c: LeagueConfig): void {
  if (c.pair != null) c.pair = pairGames(c);
}
