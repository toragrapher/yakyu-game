// 検証ツール：自球団を自動で運営して何年か続け、資金の流れを確かめる
// 使い方： npx tsx tools/economy.ts omakase|expansion|tryout [年数] [シード] [active]
// active を付けると、普通の遊び方に近づける（使える資金の範囲で助っ人を獲り、施設を上げ、割に合うトレードの打診を受け、高い主力から順に契約する）
import { recommended, suggestTerms } from '../src/core/multiYear';
import { SEAT_WORK, VISION } from '../src/config/ballpark';
import type { SeatKey } from '../src/config/gate';
import { orderPark, orderWork, planCost, workOptions } from '../src/core/ballpark';
import { estimateParkGain } from '../src/core/gate';
import { FACILITIES, FACILITY_MAX, UPGRADE_COST } from '../src/config/facilities';
import { GROWTH_LAG_CLEAR } from '../src/config/newClub';
import { facilityLevel, upgradeFacility } from '../src/core/facilities';
import { availableFunds, payroll } from '../src/core/finance';
import { autoPick, chooseMethod, finishFounding, startFounding, type MemberMethod } from '../src/core/founding';
import { autoRoster, autoActive, autoFa, closeYear, finishCamp, finishContracts, finishRoster, makeOffer, passWeek, syncFirstYear } from '../src/core/offseason/offseason';
import { overall } from '../src/core/ratings';
import { advanceDays } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import { standingsTable } from '../src/core/season/standings';
import { sendBulk, sendOffer, talkOf, waitingTalks, wishView } from '../src/core/negotiation';
import { Rng } from '../src/core/rng';
import { returnOffer, returnProfit, takeSupport } from '../src/core/owner';
import { foreignCount, foreignReport } from '../src/core/foreign';
import { answerOffer, tradeValue } from '../src/core/trade';
import { headOf, matchTactics } from '../src/core/tactics';
import { autoPromo } from '../src/core/promo';
import { chooseSponsor, chooseTv, fanScale, sellNaming } from '../src/core/revenue';
import { emergencyFill, openingShortfall, suggestFree } from '../src/core/tryout';
import { answerAbroad, openAsks } from '../src/core/overseas';
import { playDraft } from '../tests/helpers';

const method = (process.argv[2] ?? 'expansion') as MemberMethod;
const years = Number(process.argv[3] ?? 4);
const seed = Number(process.argv[4] ?? 11);
const activeMode = process.argv[5] === 'active';
const oku = (n: number) => (n / 10000).toFixed(1).padStart(6);
const f = startFounding(seed, 2027, { teamCounts: [6, 6], games: null, interleague: { mode: 'period', games: 18 }, dh: [true, true], postseason: { teams: [3, 3], advantage: true } }, 0, {
  name: '湘南シーガルズ', shortName: '湘南', homePref: '神奈川県',
  stadium: { name: '湘南スタジアム', size: 'normal', fence: 'normal', terrace: false, dome: false, turf: 'natural', seaside: true },
  logo: { shape: 'shield', motif: 'wave', text: 'S', main: '#0b3d91', sub: '#f2a900' }, colorMain: '#0b3d91', colorSub: '#f2a900',
});
chooseMethod(f, method);
if (method !== 'omakase') autoPick(f);
const w = finishFounding(f);
console.log(`${method}：設立時 残高${oku(w.finance!.balance)}億 使える${oku(availableFunds(w))}億 年俸${oku(payroll(w))}億`);

/** 助っ人と交渉する：画面で見える希望だけを頼りに条件を出し、断られたら上げて出し直す。戦力の整理の間、1週間ずつ進める */
function negotiateForeigners(): void {
  const mid = (r: [number, number]) => (r[0] + r[1]) / 2;
  const rng = new Rng(seed);
  do {
    for (const t of Object.values(w.talks ?? {})) {
      if (t.status === 'counter' && foreignCount(w, w.userTeamId) + waitingTalks(w).length < 4) sendOffer(w, rng, t.playerId, { ...t.terms, salary: Math.round(t.terms.salary * 1.1), years: Math.max(2, t.terms.years), firstTeam: true });
    }
    for (let i = foreignCount(w, w.userTeamId) + waitingTalks(w).length; i < 4; i++) {
      const best = (w.foreign?.candidates ?? []).filter((p) => !talkOf(w, p.id)).map((p) => ({ p, v: wishView(w, p.id) }))
        .filter(({ v }) => availableFunds(w) - mid(v.salary) * 1.3 >= 20000)
        .map(({ p, v }) => ({ p, v, s: mid(foreignReport(w, p).now) - mid(v.salary) / 6000 })).sort((a, b) => b.s - a.s)[0];
      if (!best) break;
      const salary = Math.round(mid(best.v.salary) * 1.03);
      if (sendOffer(w, rng, best.p.id, { salary, years: best.v.years ?? 1, bonus: 0, firstTeam: best.v.firstTeam ?? true })) break;
    }
  } while (waitingTalks(w).length && !passWeek(w));
}

/** 自由契約の交渉：足りない人数を「おまかせで選ぶ」→ 希望額で条件を出す → 1週間待つ、を繰り返す。期限の日にまだ足りなければ、その場で埋める */
function negotiateFree(): void {
  const rng = new Rng(seed + w.season.year);
  for (let i = 0; i < 9; i++) {
    const wait = waitingTalks(w).filter((t) => t.kind === 'free').map((t) => t.playerId);
    const ids = suggestFree(w, wait);
    if (ids.length) sendBulk(w, rng, ids, 0);
    if (!waitingTalks(w).length || passWeek(w)) break;
  }
  if (openingShortfall(w).length) { emergencyFill(w, rng); filled++; }
}
let filled = 0;
let posted = 0;
let supports = 0;
let returns = 0;
playDraft(w, 5, 1, true);
syncFirstYear(w);
negotiateFree();
autoRoster(w);
{
  if (activeMode) autoPromo(w);
  const why = finishRoster(w) ?? finishCamp(w, availableFunds(w) >= 15000 ? 'kagoshima' : 'home-farm');
  if (why) throw new Error(why);
}
/** 主力28人の総合の平均 */
const power = (id: number) => {
  const ps = w.players.filter((p) => p.teamId === id && !p.retired).map(overall).sort((a, b) => b - a).slice(0, 28);
  return ps.reduce((a, b) => a + b, 0) / ps.length;
};
const ranks: number[] = [];
const gaps: string[] = [];
const winners: number[] = [];
const parks: string[] = [];
/** 他球団のようす（最小・平均・最大） */
const ai: string[] = [];
const range = (xs: number[], d = 0) => `${Math.min(...xs).toFixed(d)}〜${(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(d)}〜${Math.max(...xs).toFixed(d)}`;
/** 球場：years 年で元が取れそうな座席・ビジョンを頼み、手元に keep を残せるなら新球場を建てる */
function investPark(within: number, keep: number): void {
  const plan = { name: '新球場', site: 'suburb' as const, scale: 'middle' as const, size: 'normal' as const, fence: 'normal' as const, turf: 'natural' as const, terrace: false, dome: false };
  const c = planCost(plan);
  if (availableFunds(w) > c.down + c.yearly + keep && !orderPark(w, plan)) parks.push(`${w.season.year}新球場`);
  for (const o of workOptions(w)) {
    if (o.why || (o.key !== 'seat' && o.key !== 'vision') || availableFunds(w) < keep + o.cost + o.upkeep) continue;
    const g = o.key === 'seat' ? estimateParkGain(w, w.userTeamId, { [o.to as SeatKey]: SEAT_WORK[o.to as SeatKey].add }) : estimateParkGain(w, w.userTeamId, {}, VISION.light);
    if ((g - o.upkeep) * within >= o.cost && !orderWork(w, o.key, o.to)) parks.push(`${w.season.year}${o.to ?? 'V'}`);
  }
}
for (let y = 0; y < years; y++) {
  // メインの案内どおり、采配をヘッドコーチの得意な方針に合わせる
  if (activeMode && headOf(w)?.style) w.season.settings[w.userTeamId].tactics = matchTactics(w.season.settings[w.userTeamId].tactics, headOf(w)!.style!);
  const open = `開幕 残高${oku(w.finance!.balance)} 使える${oku(availableFunds(w))} 年俸${oku(payroll(w))}`;
  let low = Infinity;
  while (!w.season.finished) {
    advanceDays(w, 1);
    low = Math.min(low, w.finance!.balance);
  }
  const s = w.season.standings.first[w.userTeamId];
  const rank = standingsTable(w, 'first', w.teams.find((t) => t.id === w.userTeamId)!.league).findIndex((r) => r.teamId === w.userTeamId) + 1;
  ranks.push(rank);
  const rivals = w.teams.filter((t) => t.id !== w.userTeamId);
  gaps.push((power(w.userTeamId) - rivals.reduce((a, t) => a + power(t.id), 0) / rivals.length).toFixed(1));
  winners.push(standingsTable(w, 'first', w.teams.find((t) => t.id === w.userTeamId)!.league)[0].teamId);
  if (w.clubs) ai.push(`${w.season.year} 残高${range(Object.values(w.clubs).map((c) => c.balance / 10000))} 年俸${range(rivals.map((t) => payroll(w, t.id) / 10000))} 施設${range(Object.values(w.clubs).map((c) => Object.values(c.facilities).reduce((a, b) => a + b, 0) / 8), 1)} 助っ人${range(rivals.map((t) => foreignCount(w, t.id)), 1)} 支配下${range(rivals.map((t) => w.players.filter((p) => p.teamId === t.id && !p.retired && p.contract === 'roster').length))} 力${range(rivals.map((t) => power(t.id)), 1)}`);
  runPostseason(w);
  const before = w.finance!.balance;
  playDraft(w, 5, 1, true);
  const picks = w.draft!.picks.filter((x) => x.teamId === w.userTeamId).length;
  closeYear(w);
  const closed = w.finance!.balance;
  if (process.argv.includes('park')) console.log(`  使える${oku(availableFunds(w))} ファン${Math.round(w.fans![w.userTeamId].core / 10000)}+${Math.round(w.fans![w.userTeamId].light / 10000)}万 見込み ${workOptions(w).filter((o) => o.key === 'seat' || o.key === 'vision').map((o) => `${o.to ?? 'V'}${((o.key === 'seat' ? estimateParkGain(w, w.userTeamId, { [o.to as SeatKey]: SEAT_WORK[o.to as SeatKey].add }) : estimateParkGain(w, w.userTeamId, {}, VISION.light)) / 10000).toFixed(1)}/${o.cost / 10000}`).join(' ')}`);
  // 契約は、強ければ成績連動のスポンサーを選ぶ。年間の予定はおまかせ
  if (activeMode) { chooseTv(w, fanScale(w) > 1.15 ? 'net' : 'national'); chooseSponsor(w, rank <= 2 ? 2 : 1); if (process.argv.includes('naming')) sellNaming(w, 0); }
  if (takeSupport(w) === null) supports++;
  // park を付けると、選手より先に球場へお金を回す
  if (process.argv.includes('park')) investPark(5, 20000);
  let left = 0;
  const talks = Object.values(w.offseason!.contracts);
  if (activeMode) talks.sort((a, b) => overall(w.players.find((p) => p.id === b.playerId)!) - overall(w.players.find((p) => p.id === a.playerId)!));
  for (const c of talks) {
    if (c.status !== 'pending' && c.status !== 'option') continue;
    const p = w.players.find((x) => x.id === c.playerId)!;
    // FA権が近い主力には、目安の条件で複数年契約を持ちかける（遊ぶ人が、おすすめに従う場合）
    if (c.status === 'option' || recommended(w, p)) {
      const t = suggestTerms(w, p, c.wish);
      const m = makeOffer(w, c.playerId, t.salary, { years: t.years, bonus: 0, firstTeam: false });
      if (c.status !== 'pending') { if ('result' in m && m.result === 'left') left++; continue; }
    }
    let r = makeOffer(w, c.playerId, c.wish);
    while ('error' in r || r.result === 'refused') r = makeOffer(w, c.playerId, Math.min(c.wish, c.current));
    if (r.result === 'left') left++;
  }
  for (const a of openAsks(w)) { answerAbroad(w, a.playerId, 'allow'); posted++; }
  finishContracts(w);
  autoFa(w);
  autoActive(w);
  if (activeMode) {
    // 設立したばかりの間は、伸びの遅れをなくすために、練習場を先に整える
    for (const key of ['batting', 'pitching', 'batting', 'pitching'] as const) {
      const lv = facilityLevel(w, key);
      if (lv < GROWTH_LAG_CLEAR && availableFunds(w) >= 40000 + UPGRADE_COST[lv - 1]) upgradeFacility(w, key);
    }
    // 余裕があれば、レベルの低い施設から上げる
    for (;;) {
      const key = FACILITIES.map((f) => f.key).sort((a, b) => facilityLevel(w, a) - facilityLevel(w, b))[0];
      const lv = facilityLevel(w, key);
      if (lv >= FACILITY_MAX || availableFunds(w) < 100000 + UPGRADE_COST[lv - 1] || upgradeFacility(w, key)) break;
    }
    investPark(5, 100000);
    for (let i = (w.trade?.offers.length ?? 0) - 1; i >= 0; i--) {
      const o = w.trade!.offers[i];
      const val = (ids: number[]) => ids.reduce((s2, id) => s2 + tradeValue(w.players.find((p) => p.id === id)!), 0);
      if (o && val(o.get) - (o.cash / 10000) * 60 > val(o.give)) answerOffer(w, i, true);
    }
    negotiateForeigners();
  }
  // 補強の後に余裕があれば、利益をオーナーへ満額還元する
  const full = activeMode ? returnOffer(w)?.full : 0;
  if (full && availableFunds(w) - full >= 60000 && !returnProfit(w, full)) returns++;
  if (takeSupport(w) === null) supports++;
  negotiateFree();
  autoRoster(w);
  // けがや引退で足りないポジションがあれば、もう一度埋める
  if (openingShortfall(w).length) emergencyFill(w, new Rng(seed));
  const why = finishRoster(w) ?? finishCamp(w, availableFunds(w) > 15000 ? 'kagoshima' : 'home-farm');
  console.log(`${w.season.year - 1}年 ${open}｜${s.w}勝${s.l}敗 ${rank}位｜途中の最低${oku(low)} 締める前${oku(before)} 後${oku(closed)}｜指名${picks} 決裂${left}${w.tenure?.fired ? `｜解任：${w.tenure.fired}` : ''}${why ? `｜止まった：${why}` : ''}`);
  if (why) break;
}
if (ai.length) console.log(`他球団（最小〜平均〜最大）\n${ai.join('\n')}`);
console.log(`球場 ${parks.join('・') || 'なし'}　他球団の増設 ${Object.entries(w.parks ?? {}).filter(([id]) => Number(id) !== w.userTeamId).map(([, p]) => Object.values(p.seats).reduce((a, b) => a + b, 0) + p.vision).join(',') || 'なし'}`);
console.log(`海外へ送り出した ${posted}人　今海外にいる ${(w.overseas ?? []).length}人`);
console.log(`その場で埋めた回数 ${filled}　緊急支援 ${supports}回　利益の還元 ${returns}回　最後の信頼 ${w.owner?.trust}`);
console.log(`まとめ ${method} ${seed}：順位 ${ranks.join('')}｜4年目からの平均 ${(ranks.slice(3).reduce((a, b) => a + b, 0) / Math.max(1, ranks.length - 3)).toFixed(1)}｜主力の差 ${gaps.join(' ')}｜リーグ1位の球団 ${winners.join(' ')}`);
