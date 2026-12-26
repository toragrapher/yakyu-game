// 検証ツール：自球団を自動で運営して何年か続け、資金の流れを確かめる
// 使い方： npx tsx tools/economy.ts omakase|expansion|tryout [年数] [シード] [active]
// active を付けると、普通の遊び方に近づける（使える資金の範囲で助っ人を獲り、割に合うトレードの打診を受け、高い主力から順に契約する）
import { availableFunds, payroll } from '../src/core/finance';
import { autoPick, chooseMethod, finishFounding, startFounding, type MemberMethod } from '../src/core/founding';
import { autoActive, autoFa, closeYear, finishCamp, finishContracts, finishRoster, makeOffer, releasePlayer, userRosterCount } from '../src/core/offseason/offseason';
import { overall } from '../src/core/ratings';
import { advanceDays } from '../src/core/season/advance';
import { runPostseason } from '../src/core/season/postseason';
import { standingsTable } from '../src/core/season/standings';
import { foreignBonus, foreignCount, foreignReport, signForeigner } from '../src/core/foreign';
import { answerOffer, tradeValue } from '../src/core/trade';
import { autoFillTryout } from '../src/core/tryout';
import { completeFirstYear, playDraft } from '../tests/helpers';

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

/** 使える資金の範囲で、報告の真ん中の力が年俸に見合う助っ人を4人まで獲る */
function signForeigners(): void {
  for (let i = foreignCount(w, w.userTeamId); i < 4; i++) {
    const best = (w.foreign?.candidates ?? [])
      .filter((p) => availableFunds(w) - (p.salary + foreignBonus(p)) >= 20000)
      .map((p) => { const r = foreignReport(w, p).now; return { p, v: (r[0] + r[1]) / 2 - p.salary / 6000 }; })
      .sort((a, b) => b.v - a.v)[0];
    if (!best || signForeigner(w, best.p.id)) break;
  }
}
completeFirstYear(w);
for (let y = 0; y < years; y++) {
  const open = `開幕 残高${oku(w.finance!.balance)} 使える${oku(availableFunds(w))} 年俸${oku(payroll(w))}`;
  let low = Infinity;
  while (!w.season.finished) {
    advanceDays(w, 1);
    low = Math.min(low, w.finance!.balance);
  }
  const s = w.season.standings.first[w.userTeamId];
  const rank = standingsTable(w, 'first', w.teams.find((t) => t.id === w.userTeamId)!.league).findIndex((r) => r.teamId === w.userTeamId) + 1;
  runPostseason(w);
  const before = w.finance!.balance;
  playDraft(w, 5, 1);
  const picks = w.draft!.picks.filter((x) => x.teamId === w.userTeamId).length;
  closeYear(w);
  const closed = w.finance!.balance;
  let left = 0;
  const talks = Object.values(w.offseason!.contracts);
  if (activeMode) talks.sort((a, b) => overall(w.players.find((p) => p.id === b.playerId)!) - overall(w.players.find((p) => p.id === a.playerId)!));
  for (const c of talks) {
    let r = makeOffer(w, c.playerId, c.wish);
    while ('error' in r || r.result === 'refused') r = makeOffer(w, c.playerId, Math.min(c.wish, c.current));
    if (r.result === 'left') left++;
  }
  finishContracts(w);
  autoFa(w);
  autoActive(w);
  if (activeMode) {
    for (let i = (w.trade?.offers.length ?? 0) - 1; i >= 0; i--) {
      const o = w.trade!.offers[i];
      const val = (ids: number[]) => ids.reduce((s2, id) => s2 + tradeValue(w.players.find((p) => p.id === id)!), 0);
      if (o && val(o.get) - (o.cash / 10000) * 60 > val(o.give)) answerOffer(w, i, true);
    }
    signForeigners();
  }
  autoFillTryout(w);
  while (userRosterCount(w).roster > 70) {
    releasePlayer(w, w.players.filter((p) => p.teamId === w.userTeamId && !p.retired && p.contract === 'roster').sort((a, b) => overall(a) - overall(b))[0].id);
  }
  const why = finishRoster(w) ?? finishCamp(w, availableFunds(w) > 15000 ? 'kagoshima' : 'home-farm');
  console.log(`${w.season.year - 1}年 ${open}｜${s.w}勝${s.l}敗 ${rank}位｜途中の最低${oku(low)} 締める前${oku(before)} 後${oku(closed)}｜指名${picks} 決裂${left}${w.tenure?.fired ? `｜解任：${w.tenure.fired}` : ''}${why ? `｜止まった：${why}` : ''}`);
  if (why) break;
}
