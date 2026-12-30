// ドラフト会議：候補の生成、スカウト（能力の幅）、1位の抽選、2位以降と育成の指名、入団
import { POLICIES } from '../config/aiClub';
import { ACADEMY } from '../config/revenue';
import { clubPay } from './clubs';
import { academyPower } from './promo';
import { teamNeed, tradeGroup } from './trade';
import {
  AI_EVAL_NOISE, AI_MIN_PICKS, AI_NEED_COUNT, AI_NEED_STRENGTH, AI_IKUSEI_PICKS_MAX, AI_REGULAR_PICKS, BID_CAUTION, BID_SPREAD, CANDIDATES_PER_TEAM, CAREER_MIX, DRAFT_POSITION_WEIGHTS,
  IKUSEI_BONUS, IKUSEI_SALARY, MAX_IKUSEI_PICKS, MAX_REGULAR_PICKS, LOTTERY_EDGE, PROSPECT_QUOTA, PROSPECT_TIERS, REPORT_MIN_WIDTH, ROOKIE_NOW, ROOKIE_SALARY,
  SCOUT_BASE_WIDTH, SCOUT_MIN_WIDTH, SCOUT_NARROW_RATE, SCOUT_SEEN, SCOUT_VISITS_PER_MONTH, SIGNING_BONUS,
} from '../config/draft';
import { ROSTER_TEMPLATE } from '../config/generate';
import { generatePlayer } from './generate/player';
import { fullName } from './labels';
import { NameRegistry } from './names';
import { batterOverall, overall, pitcherOverall, potentialOverall } from './ratings';
import { Rng } from './rng';
import { standingsTable } from './season/standings';
import { extraVisits, scoutWidthFactor } from './facilities';
import { regionOf, regionWidth } from './scouts';
import { noteMove } from './career';
import { availableFunds, pay, registerJoin } from './finance';
import { startIkusei } from './ikusei';
import { refuseChance } from './keep';
import { ensureNumbers } from './numbers';
import { canAffordMember } from './tryout';
import type { DraftEvent, DraftLottery, DraftState, World } from './season/types';
import type { BatAbilities, FieldPos, MainPos, PitchAbilities, PitcherRole, Player } from './types';

const BAT_KEYS = ['contact', 'power', 'speed', 'defense'] as const;
const PITCH_KEYS = ['velocity', 'control', 'breaking', 'stamina'] as const;

function withRng<T>(w: World, fn: (rng: Rng) => T): T {
  const rng = new Rng(0);
  rng.state = w.rngState;
  const out = fn(rng);
  w.rngState = rng.state;
  return out;
}

/**
 * 今のドラフト（なければ候補を作る）。ふだんはそのシーズンの秋のドラフト（開幕と同時に候補を作り、シーズン中に視察できる）。
 * 球団設立の年は、開幕前に行う最初のドラフト（前の年の秋）
 */
export function ensureDraftCandidates(w: World): DraftState {
  const first = !!w.offseason?.firstYear;
  return startDraft(w, first ? w.season.year - 1 : w.season.year, first);
}

/** 今年の候補に出る、アカデミー出身の選手の球団（1人につき1つ）。多すぎないよう、有望な候補の半分まで */
function academyClubs(w: World, rng: Rng, year: number): number[] {
  const out: number[] = [];
  for (const t of w.teams) {
    const n = ACADEMY.prospects[academyPower(w, t.id, year)];
    if (!n) continue;
    const got = Math.floor(n) + (rng.chance(n % 1) ? 1 : 0);
    for (let i = 0; i < got; i++) out.push(t.id);
  }
  return rng.shuffle(out).slice(0, Math.floor((w.teams.length * PROSPECT_QUOTA.reduce((s, q) => s + q.perTeam, 0)) / 2));
}

/** 新人の今の力を、レギュラーを張れるくらいまでに抑える（将来性は変えない） */
export function temperRookie(p: Player, rng: Rng): void {
  const over = overall(p) - ROOKIE_NOW.soft;
  if (over <= 0 || rng.chance(ROOKIE_NOW.rare)) return;
  const cur = (p.pitch ?? p.bat) as unknown as Record<string, number>;
  for (const k of Object.keys(cur)) cur[k] = Math.max(1, Math.round(cur[k] - over * (1 - ROOKIE_NOW.rate)));
}

/** ドラフト候補を作る（すでにその年の分があればそれを返す） */
export function startDraft(w: World, year = w.season.year, firstYear = false): DraftState {
  if (w.draft && w.draft.year === year) return w.draft;
  return withRng(w, (rng) => {
    const names = new NameRegistry(w.usedNames);
    const candidates: Player[] = [];
    const scout: DraftState['scout'] = {};
    const n = w.teams.length * CANDIDATES_PER_TEAM;
    // 有望な候補は決まった人数。並び順からは分からないように混ぜる
    const tiers = PROSPECT_QUOTA.flatMap((q) => Array.from({ length: Math.round(q.perTeam * w.teams.length) }, () => q.capShift));
    while (tiers.length < n) tiers.push(rng.weighted(PROSPECT_TIERS.map((t) => [t, t.weight] as const)).capShift);
    // アカデミー出身：有望な候補のうちの何人かが、球団の地元の高校生になる（有望な候補の総数は変わらない）
    const alumni = academyClubs(w, rng, year);
    for (const capShift of rng.shuffle(tiers)) {
      const club = capShift > 0 ? alumni.pop() : undefined;
      const c = club != null ? CAREER_MIX[0] : rng.weighted(CAREER_MIX.map((x) => [x, x.weight] as const));
      const slot = rng.weighted(DRAFT_POSITION_WEIGHTS);
      const [pos, role] = slot.startsWith('P:') ? ['P', slot.slice(2)] : [slot, undefined];
      const p = generatePlayer(rng, names, w.nextPlayerId++, {
        pos: pos as MainPos, role: role as PitcherRole | undefined, teamId: null, age: rng.int(c.age[0], c.age[1]), capShift,
      });
      temperRookie(p, rng);
      p.career = c.career;
      p.proYears = 0;
      p.draftTeamId = null;
      if (club != null) p.birthPref = w.teams.find((t) => t.id === club)!.homePref;
      candidates.push(p);
      const offsets: Record<string, number> = {};
      for (const k of [...BAT_KEYS, ...PITCH_KEYS]) {
        offsets[k] = rng.next();
        offsets[`cap:${k}`] = rng.next();
      }
      scout[p.id] = { visits: 0, offsets, ...(club != null ? { academy: club, ...(club === w.userTeamId ? { seen: academySeen(p) } : {}) } : {}) };
    }
    w.usedNames = names.toArray();
    // AI球団の指名数の目標
    const aiTargets: DraftState['aiTargets'] = {};
    for (const t of w.teams) aiTargets[t.id] = [rng.int(AI_REGULAR_PICKS[0], AI_REGULAR_PICKS[1]), rng.int(0, AI_IKUSEI_PICKS_MAX)];
    w.draft = {
      year,
      firstYear,
      lottery: null,
      events: [],
      phase: 'scouting',
      candidates,
      scout,
      visitLog: {},
      picks: [],
      round1Pending: [],
      log: [],
      order: [],
      turn: 0,
      round: 1,
      passed: [],
      aiTargets,
    };
    return w.draft;
  });
}

// ---------- スカウト（能力の幅） ----------

/** その能力が、これまでの視察で見えた回数 */
export function seenCount(d: Pick<DraftState, 'scout'>, id: number, key: string): number {
  const s = d.scout[id];
  return s?.seen ? (s.seen[key] ?? 0) : (s?.visits ?? 0);
}
/** 自球団のアカデミー出身か（子どものころから見ているので、初めから能力の幅が狭い） */
export const isAcademy = (w: World, d: Pick<DraftState, 'scout'>, id: number): boolean => d.scout[id]?.academy === w.userTeamId;
/** 候補の「見えている」記録。自球団のアカデミー出身は、何回か視察したのと同じ */
function academySeen(p: Player): Record<string, number> {
  return Object.fromEntries((p.mainPos === 'P' ? PITCH_KEYS : BAT_KEYS).map((k) => [k, ACADEMY.seen]));
}

/** 能力の幅の大きさ（ポイント）。視察で見えた能力だけ狭くなる */
export function scoutWidth(d: Pick<DraftState, 'scout'>, id: number, key: string, k = 1): number {
  const n = seenCount(d, id, key);
  return Math.max(n ? SCOUT_MIN_WIDTH : REPORT_MIN_WIDTH, SCOUT_BASE_WIDTH * k * Math.pow(SCOUT_NARROW_RATE, n));
}

/** 本当の値を含む幅 [下, 上] */
function rangeOf(d: Pick<DraftState, 'scout'>, p: Player, key: string, truth: number, k: number): [number, number] {
  const cap = key.startsWith('cap:');
  const wdt = scoutWidth(d, p.id, cap ? key.slice(4) : key, k) * (cap ? 1.3 : 1);
  const u = d.scout[p.id]?.offsets[key] ?? 0.5;
  const lo = Math.max(1, Math.round(truth - u * wdt));
  const hi = Math.min(100, Math.round(truth + (1 - u) * wdt));
  return [lo, hi];
}

export interface ScoutReport {
  abilities: { key: string; range: [number, number] }[];
  now: [number, number];
  pot: [number, number];
}

/** その候補の能力の幅の倍率（自球団のスカウト体制による） */
export const widthFactor = (w: World, p: Player) => scoutWidthFactor(w) * regionWidth(w, regionOf(p.birthPref));

/** スカウト報告（画面に出すのはランクの幅だけ）。widthK は widthFactor の値 */
export function scoutReport(d: Pick<DraftState, 'scout'>, p: Player, widthK = 1): ScoutReport {
  const isP = p.mainPos === 'P';
  const keys = isP ? PITCH_KEYS : BAT_KEYS;
  const cur = (isP ? p.pitch! : p.bat) as unknown as Record<string, number>;
  const cap = (isP ? p.pitchCap! : p.batCap) as unknown as Record<string, number>;
  const abilities = keys.map((k) => ({ key: k, range: rangeOf(d, p, k, cur[k], widthK) }));
  const capRanges = keys.map((k) => rangeOf(d, p, `cap:${k}`, cap[k], widthK));
  const ov = (vals: number[]) => {
    if (isP) {
      const a: PitchAbilities = { velocity: vals[0], control: vals[1], breaking: vals[2], stamina: vals[3] };
      return pitcherOverall(a, p.role!);
    }
    const b: BatAbilities = { contact: vals[0], power: vals[1], speed: vals[2], defense: vals[3] };
    return batterOverall(b, p.mainPos as FieldPos);
  };
  const top = ov(abilities.map((a) => a.range[1]));
  // 新人の即戦力は、めったにAまで届かない。4つの能力の上端を全部足した、ありえない高さは見せない
  const rookie = p.proYears === 0 && !p.foreign;
  return {
    abilities,
    now: [ov(abilities.map((a) => a.range[0])), rookie ? Math.min(top, Math.max(ROOKIE_NOW.seen, ov(keys.map((k) => cur[k])))) : top],
    pot: [ov(capRanges.map((r) => r[0])), ov(capRanges.map((r) => r[1]))],
  };
}

/** 今の日付（シーズン中は次の試合日、ポストシーズン中はその日） */
export function todayOf(w: World): string {
  const s = w.season;
  if (w.offseason?.date) return w.offseason.date;
  if (s.postseason) return s.postseason.date;
  return s.schedule.days[Math.min(s.dayIndex, s.schedule.days.length - 1)].date;
}

/** 今月の視察の残り回数 */
export function visitsLeftThisMonth(w: World): number {
  const d = w.draft!;
  const month = todayOf(w).slice(0, 7);
  return SCOUT_VISITS_PER_MONTH + extraVisits(w) - (d.visitLog[month]?.length ?? 0);
}

/** 今すぐできる視察の回数（ドラフト会議が始まっているなど、視察できない時期は0） */
export const visitsOpen = (w: World): number => (w.draft?.phase === 'scouting' ? Math.max(0, visitsLeftThisMonth(w)) : 0);

/** 今月すでに視察した候補か */
export function visitedThisMonth(w: World, id: number): boolean {
  return (w.draft!.visitLog[todayOf(w).slice(0, 7)] ?? []).includes(id);
}

/** 今度の視察でわかる能力：4つのうち1〜3個。選手と回数で決まり、読み込み直しても変わらない */
function visitKeys(w: World, p: Player, n: number): string[] {
  const rng = new Rng((w.seed ^ Math.imul(p.id, 2654435761) ^ Math.imul(w.draft!.year, 40503) ^ Math.imul(n + 1, 0x5bd1e995)) >>> 0);
  const keys: readonly string[] = p.mainPos === 'P' ? PITCH_KEYS : BAT_KEYS;
  const got = new Set(rng.shuffle([...keys]).slice(0, rng.int(...SCOUT_SEEN)));
  return keys.filter((k) => got.has(k));
}

/** 視察する（見えた能力の幅が狭くなる）。1か月に3回まで、同じ月に同じ選手は1回まで */
export function visit(w: World, id: number): string | null {
  const d = w.draft!;
  if (d.phase !== 'scouting') return 'ドラフト会議が始まったので、視察はできません';
  if (!d.candidates.some((p) => p.id === id)) return '候補にいない選手です';
  const month = todayOf(w).slice(0, 7);
  const log = (d.visitLog[month] ??= []);
  // スカウトルームのレベルで増えた回数も数える
  const max = SCOUT_VISITS_PER_MONTH + extraVisits(w);
  if (log.length >= max) return `今月の視察は${max}回までです`;
  if (log.includes(id)) return 'この選手は今月すでに視察しました';
  log.push(id);
  const s = d.scout[id];
  const p = d.candidates.find((x) => x.id === id)!;
  const seen = (s.seen ??= Object.fromEntries((p.mainPos === 'P' ? PITCH_KEYS : BAT_KEYS).map((k) => [k, s.visits])));
  s.last = visitKeys(w, p, s.visits);
  for (const k of s.last) seen[k] = (seen[k] ?? 0) + 1;
  s.visits++;
  return null;
}

/** ドラフト会議の途中か（1位指名を始めてから、終わるまで） */
export const draftMeeting = (w: World | null | undefined): boolean => !!w?.draft && w.draft.phase !== 'scouting' && w.draft.phase !== 'done';

/** もうすぐドラフト会議を始められるか（ポストシーズンが終わった後か、設立の年の最初） */
export const draftSoon = (w: World | null | undefined): boolean => w?.draft?.phase === 'scouting' && (!!w.season.postseason?.finished || !!w.draft.firstYear);

// ---------- 指名 ----------

export function available(d: DraftState): Player[] {
  const taken = new Set(d.picks.map((x) => x.playerId));
  return d.candidates.filter((p) => !taken.has(p.id));
}

const slotOf = (p: Player) => (p.mainPos === 'P' ? `P:${p.role === 'SP' ? 'SP' : 'RP'}` : p.mainPos);

/** 他球団の指名：将来性と今の力（重みは方針しだい）に、足りないポジションの上乗せと、見る目のぶれ（スカウトルームで小さくなる） */
function aiChoose(w: World, rng: Rng, teamId: number): Player | null {
  return aiRate(w, rng, teamId)[0]?.p ?? null;
}

/**
 * 他球団の1位入札：ほしい選手の中から、競合して外れる見込みも考えて選ぶ。
 * rivals は、この回に入札するほかの球団の数
 */
function aiBid(w: World, rng: Rng, teamId: number, rivals: number): Player | null {
  const rated = aiRate(w, rng, teamId);
  if (rated.length < 2) return rated[0]?.p ?? null;
  // 世間の評判（誰が見ても高い選手ほど、入札が集まる）
  const fame = new Map(rated.map(({ p }) => [p.id, Math.exp((overall(p) * 0.4 + potentialOverall(p) * 0.6) / BID_SPREAD)]));
  const total = [...fame.values()].reduce((a, b) => a + b, 0);
  const caution = BID_CAUTION[0] + rng.next() * (BID_CAUTION[1] - BID_CAUTION[0]);
  // 外れたときは、入札が終わった後に残っている選手になる
  const fallback = rated[Math.min(rated.length - 1, rivals)].v;
  return rated.slice(0, rivals + 1).map(({ p, v }) => {
    const win = 1 / (1 + (rivals * fame.get(p.id)! * caution) / total);
    return { p, ev: v * win + fallback * (1 - win) };
  }).sort((x, y) => y.ev - x.ev)[0].p;
}

/** 候補の評価（高い順） */
function aiRate(w: World, rng: Rng, teamId: number): { p: Player; v: number }[] {
  const policy = w.clubs?.[teamId] ? POLICIES[w.clubs[teamId].policy] : POLICIES.steady;
  const roster = w.players.filter((x) => x.teamId === teamId && !x.retired && x.contract === 'roster');
  const picked = w.draft!.picks.filter((x) => x.teamId === teamId).map((x) => w.draft!.candidates.find((p) => p.id === x.playerId)!);
  const bonus = new Map<string, number>();
  const bonusOf = (p: Player) => {
    const slot = slotOf(p);
    if (!bonus.has(slot)) {
      const need = ROSTER_TEMPLATE.filter((t) => slotOf({ mainPos: t.pos, role: t.role ?? null } as Player) === slot).reduce((s, t) => s + t.count, 0);
      const have = roster.filter((x) => slotOf(x) === slot).length + picked.filter((x) => slotOf(x) === slot).length;
      const already = picked.filter((x) => tradeGroup(x) === tradeGroup(p)).length;
      bonus.set(slot, (have < need ? AI_NEED_COUNT : 0) + (teamNeed(w, teamId, tradeGroup(p)) - 1) * AI_NEED_STRENGTH - already);
    }
    return bonus.get(slot)!;
  };
  const noise = AI_EVAL_NOISE * scoutWidthFactor(w, teamId);
  return available(w.draft!)
    .map((p) => ({ p, v: overall(p) * (1 - policy.potential) + potentialOverall(p) * policy.potential + bonusOf(p) + (w.draft!.scout[p.id]?.academy === teamId ? ACADEMY.aiBonus : 0) + rng.normal(0, noise) }))
    .sort((a, b) => b.v - a.v);
}

function teamName(w: World, id: number): string {
  return w.teams.find((t) => t.id === id)!.name;
}

/** その順位の契約金（万円） */
export function bonusFor(round: number, ikusei: boolean): number {
  return ikusei ? IKUSEI_BONUS : SIGNING_BONUS[Math.min(round - 1, SIGNING_BONUS.length - 1)];
}

function addPick(w: World, teamId: number, p: Player, round: number, ikusei: boolean): void {
  const d = w.draft!;
  const bonus = bonusFor(round, ikusei);
  d.picks.push({
    round, ikusei, teamId, playerId: p.id,
    bonus,
    salary: ikusei ? IKUSEI_SALARY : ROOKIE_SALARY[Math.min(round - 1, ROOKIE_SALARY.length - 1)],
  });
  // 自球団は指名のときに契約金を払う
  if (teamId === w.userTeamId) pay(w, `ドラフト契約金（${fullName(p)}）`, -bonus);
  else clubPay(w, teamId, 'draft', -bonus);
  d.log.push(`${ikusei ? `育成${round}位` : `${round}位`}：${teamName(w, teamId)} → ${fullName(p)}`);
  if (ikusei || round > 1) noteTurn(d, teamId, p.id);
}

/** 2位以降の指名（playerId が null なら、指名を終えた）を、画面の指名ボードで見せるためにためる */
function noteTurn(d: DraftState, teamId: number, playerId: number | null): void {
  (d.events ??= []).push({ kind: 'pick', round: d.round, ikusei: d.phase === 'ikusei', teamId, playerId });
}

/** 1位指名を始める */
export function beginRound1(w: World): void {
  const d = w.draft!;
  if (!d.firstYear && !w.season.postseason?.finished) throw new Error('ドラフト会議はポストシーズンの後です');
  d.phase = 'round1';
  // 順番は会議の初めに決める（1位の発表とくじの順にも使う）
  d.order = withRng(w, (rng) => weakOrder(w, rng, w.teams.map((t) => t.id)));
  d.round1Pending = d.order.slice();
}

/**
 * 1位指名の入札を出す（自球団の入札と、AI球団の入札を同時に）。
 * 自球団が入っていない競合は自動で抽選。自球団が入った競合は、くじ（lottery）を用意して止まる。
 * 外れた球団は入札し直し。自球団が外れたら、次の入札を待つ。
 */
export function submitRound1(w: World, userPickId: number | null): string | null {
  const d = w.draft!;
  const user = w.userTeamId;
  if (d.lottery) return '先にくじを引いてください';
  if (d.round1Pending.includes(user)) {
    if (userPickId == null) return '指名する選手を選んでください';
    if (!available(d).some((p) => p.id === userPickId)) return 'その選手はもう指名されています';
    if (!canAffordMember(w, bonusFor(1, false))) return 'お金が足りないため、1位の契約金を払えません';
  }
  withRng(w, (rng) => {
    let first = true;
    while (d.round1Pending.length > 0 && !d.lottery && (first || !d.round1Pending.includes(user))) {
      first = false;
      round1Iteration(w, rng, userPickId);
    }
  });
  if (d.round1Pending.length === 0 && !d.lottery) beginRegular(w);
  return null;
}

/** 1位指名を見送る（資金が足りないときなど）。2位以降の指名には参加できる */
export function passRound1(w: World): string | null {
  const d = w.draft!;
  if (d.phase !== 'round1') return '1位指名の途中ではありません';
  if (d.lottery) return '先にくじを引いてください';
  const i = d.round1Pending.indexOf(w.userTeamId);
  if (i < 0) return 'もう1位指名は終わっています';
  d.round1Pending.splice(i, 1);
  d.log.push(`${teamName(w, w.userTeamId)}は1位指名を見送りました`);
  if (d.round1Pending.length === 0) beginRegular(w);
  else submitRound1(w, null);
  return null;
}

/** 1回分の入札と、その結果（競合の抽選） */
function round1Iteration(w: World, rng: Rng, userPickId: number | null): void {
  const d = w.draft!;
  const user = w.userTeamId;
  const wants = new Map<number, number[]>(); // 選手 → 入札した球団
  const bids: { teamId: number; playerId: number }[] = [];
  // 入札は、2位の指名順に並べる（再入札も同じ）
  if (d.order.length) d.round1Pending.sort((x, y) => d.order.indexOf(x) - d.order.indexOf(y));
  for (const t of d.round1Pending) {
    const id = t === user ? userPickId! : aiBid(w, rng, t, d.round1Pending.length - 1)?.id;
    if (id == null) continue;
    if (!wants.has(id)) wants.set(id, []);
    wants.get(id)!.push(t);
    bids.push({ teamId: t, playerId: id });
  }
  (d.events ??= []).push({ kind: 'bids', bids });
  const losers: number[] = [];
  for (const [id, teams] of wants) {
    const p = d.candidates.find((x) => x.id === id)!;
    if (teams.length === 1) {
      addPick(w, teams[0], p, 1, false);
      continue;
    }
    // くじ：競合した球団の数だけ封筒を並べ、当たりは1枚。弱い球団から先に選び、早いほど少し当たりやすい
    const lot = { playerId: id, teams: d.order.length ? d.order.filter((t) => teams.includes(t)) : weakOrder(w, rng, teams), winning: -1, choices: {} as Record<number, number> } as DraftLottery;
    const odds = lotteryOdds(lot.teams.length);
    lot.winnerId = rng.weighted(lot.teams.map((t, i) => [t, odds[i]] as const));
    if (teams.includes(user)) {
      // 自球団より前の順番のAI球団は、先にくじを選んでおく
      for (const t of lot.teams) {
        if (t === user) break;
        lot.choices[t] = pickFreeEnvelope(rng, lot);
      }
      d.lottery = lot;
      continue;
    }
    for (const t of lot.teams) lot.choices[t] = pickFreeEnvelope(rng, lot);
    const winner = settleLottery(w, lot, false);
    for (const t of teams) if (t !== winner) losers.push(t);
  }
  // くじ待ちの球団は、まだ外れていない
  d.round1Pending = losers;
  if (d.lottery) for (const t of d.lottery.teams) if (!d.round1Pending.includes(t)) d.round1Pending.push(t);
}

/** くじを選ぶ順ごとの、当たる確率（合計1）。早いほど少し高い */
export function lotteryOdds(n: number): number[] {
  const weights = Array.from({ length: n }, (_, i) => 1 + (n > 1 ? (LOTTERY_EDGE * (n - 1 - i)) / (n - 1) : 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((x) => x / sum);
}

/** 今年の2位指名を先に始めるリーグ（1年ごとに入れ替わる） */
export const priorityLeague = (d: Pick<DraftState, 'year'>): 0 | 1 => (d.year % 2) as 0 | 1;

/**
 * 弱い球団から並べる（本物のドラフトと同じウェーバーの順）：各リーグの最下位から、優先のリーグを先にして交互に。
 * 球団の数が違うリーグどうしは、順位の割合で混ぜる。球団設立の年は、新球団が最初で、ほかはくじで決める
 */
function weakOrder(w: World, rng: Rng, ids: number[]): number[] {
  if (w.draft!.firstYear) return [...ids.filter((t) => t === w.userTeamId), ...rng.shuffle(ids.filter((t) => t !== w.userTeamId))];
  const top = priorityLeague(w.draft!);
  const rows = ([0, 1] as const).flatMap((lg) => {
    const list = standingsTable(w, 'first', lg).reverse();
    return list.map((r, i) => ({ id: r.teamId, at: (i + 0.5) / list.length, second: lg === top ? 0 : 1 }));
  });
  return rows.sort((a, b) => a.at - b.at || a.second - b.second).map((r) => r.id).filter((id) => ids.includes(id));
}

/** まだ誰も選んでいない封筒を1枚選ぶ */
function pickFreeEnvelope(rng: Rng, lot: { teams: number[]; choices: Record<number, number> }): number {
  const used = new Set(Object.values(lot.choices));
  const free = Array.from({ length: lot.teams.length }, (_, i) => i).filter((i) => !used.has(i));
  return rng.pick(free);
}

/** くじを開ける：当たりの封筒を選んだ球団が交渉権を得る */
function settleLottery(w: World, lot: DraftLottery, user: boolean): number {
  const d = w.draft!;
  const p = d.candidates.find((x) => x.id === lot.playerId)!;
  if (lot.winnerId != null) lot.winning = lot.choices[lot.winnerId];
  const winner = Number(Object.entries(lot.choices).find(([, e]) => e === lot.winning)![0]);
  d.log.push(`抽選：${fullName(p)}に${lot.teams.length}球団（${lot.teams.map((t) => teamName(w, t)).join('・')}）→ ${teamName(w, winner)}が交渉権`);
  (d.events ??= []).push({ kind: 'lottery', playerId: lot.playerId, teams: lot.teams, winnerId: winner, winning: lot.winning, choices: { ...lot.choices }, user });
  addPick(w, winner, p, 1, false);
  return winner;
}

/** 自球団がくじを選ぶ（封筒の番号）。残りのAI球団も選び、開けて結果を決める。その後、1位指名を続ける */
export function drawLottery(w: World, envelope: number): string | null {
  const d = w.draft!;
  const lot = d.lottery;
  if (!lot) return 'くじはありません';
  if (Object.values(lot.choices).includes(envelope) || envelope < 0 || envelope >= lot.teams.length) return 'そのくじは選べません';
  withRng(w, (rng) => {
    lot.choices[w.userTeamId] = envelope;
    for (const t of lot.teams) if (lot.choices[t] == null) lot.choices[t] = pickFreeEnvelope(rng, lot);
    const winner = settleLottery(w, lot, true);
    d.lottery = null;
    // 当たった球団は入札を終える。外れた球団は入札し直し
    d.round1Pending = d.round1Pending.filter((t) => t !== winner);
    // 自球団が当たったなら、残りのAI球団の入札を進める（自球団が外れたら、自球団の再入札を待つ）
    while (d.round1Pending.length > 0 && !d.lottery && !d.round1Pending.includes(w.userTeamId)) round1Iteration(w, rng, null);
  });
  if (d.round1Pending.length === 0 && !d.lottery) beginRegular(w);
  return null;
}

/** 画面で見せる出来事を取り出す（取り出したら消す） */
export function takeDraftEvents(w: World): DraftEvent[] {
  const d = w.draft;
  if (!d?.events?.length) return [];
  const out = d.events;
  d.events = [];
  return out;
}

/**
 * 2位以降の順番：2位は弱い球団から（ウェーバー）、3位は強い球団から（逆ウェーバー）と、巡ごとに折り返す。
 * 球団設立の年は新球団が最初、ほかの球団はくじで決める
 */
function beginRegular(w: World): void {
  const d = w.draft!;
  d.phase = 'regular';
  // 前の版で1位指名の途中だったセーブには、まだ順番がない
  if (!d.order.length) d.order = withRng(w, (rng) => weakOrder(w, rng, w.teams.map((t) => t.id)));
  d.round = 2;
  d.turn = 0;
  d.passed = [];
  advanceDraft(w);
}

/** 今の巡の指名順（巡ごとに折り返す） */
export function sequence(d: Pick<DraftState, 'phase' | 'round' | 'order'>): number[] {
  const firstRound = d.phase === 'regular' ? 2 : 1;
  return (d.round - firstRound) % 2 === 0 ? d.order : d.order.slice().reverse();
}

export function currentTeam(d: DraftState): number | null {
  if (d.phase !== 'regular' && d.phase !== 'ikusei') return null;
  return sequence(d)[d.turn] ?? null;
}

function countPicks(d: DraftState, teamId: number, ikusei: boolean): number {
  return d.picks.filter((x) => x.teamId === teamId && x.ikusei === ikusei).length;
}

/** 次の球団へ。全球団が指名を終えたら、育成ドラフトへ（または終了） */
function nextTurn(w: World): void {
  const d = w.draft!;
  d.turn++;
  if (d.turn >= d.order.length) {
    d.turn = 0;
    d.round++;
  }
  const maxRound = d.phase === 'regular' ? MAX_REGULAR_PICKS + 1 : MAX_IKUSEI_PICKS;
  if (d.passed.length >= d.order.length || d.round > maxRound || available(d).length === 0) {
    if (d.phase === 'regular') {
      d.phase = 'ikusei';
      d.round = 1;
      d.turn = 0;
      d.passed = [];
      d.log.push('― 育成ドラフト ―');
    } else finishDraft(w);
  }
}

/** 自球団の番が来るまで、AI球団の指名を進める */
export function advanceDraft(w: World): void {
  const d = w.draft!;
  withRng(w, (rng) => {
    for (let guard = 0; guard < 2000; guard++) {
      if (d.phase !== 'regular' && d.phase !== 'ikusei') return;
      const t = currentTeam(d)!;
      if (d.passed.includes(t)) {
        nextTurn(w);
        continue;
      }
      if (t === w.userTeamId) return;
      const ik = d.phase === 'ikusei';
      const target = d.aiTargets[t][ik ? 1 : 0] + (ik ? 0 : 1); // 支配下は1位の分を足す
      const have = countPicks(d, t, ik);
      // 契約金を払えなければ、最低限の人数で指名を終える
      const poor = !ik && have >= AI_MIN_PICKS && availableFunds(w, t) < bonusFor(d.round, ik);
      const p = have < target && !poor ? aiChoose(w, rng, t) : null;
      if (p) addPick(w, t, p, ik ? have + 1 : d.round, ik);
      else { d.passed.push(t); noteTurn(d, t, null); }
      nextTurn(w);
    }
  });
}

/** 自球団の指名 */
export function userPick(w: World, id: number): string | null {
  const d = w.draft!;
  if (currentTeam(d) !== w.userTeamId) return '自球団の番ではありません';
  if (!available(d).some((p) => p.id === id)) return 'その選手はもう指名されています';
  const ik = d.phase === 'ikusei';
  const have = countPicks(d, w.userTeamId, ik);
  if (!ik && have >= MAX_REGULAR_PICKS) return `支配下の指名は${MAX_REGULAR_PICKS}人までです`;
  if (ik && have >= MAX_IKUSEI_PICKS) return `育成の指名は${MAX_IKUSEI_PICKS}人までです`;
  if (!canAffordMember(w, bonusFor(ik ? have + 1 : d.round, ik))) return 'お金が足りないため、契約金を払えません';
  addPick(w, w.userTeamId, d.candidates.find((p) => p.id === id)!, ik ? have + 1 : d.round, ik);
  nextTurn(w);
  advanceDraft(w);
  return null;
}

/** 自球団の指名を終える（支配下、または育成） */
export function userPass(w: World): void {
  const d = w.draft!;
  if (currentTeam(d) !== w.userTeamId) return;
  d.passed.push(w.userTeamId);
  noteTurn(d, w.userTeamId, null);
  d.log.push(`${teamName(w, w.userTeamId)}は${d.phase === 'ikusei' ? '育成' : ''}指名を終えました`);
  nextTurn(w);
  advanceDraft(w);
}

/** 指名した選手を入団させる */
function finishDraft(w: World): void {
  const d = w.draft!;
  d.phase = 'done';
  const refused: string[] = [];
  for (const pk of d.picks) {
    const p = d.candidates.find((x) => x.id === pk.playerId)!;
    // 入団の拒否：獲った新人を早くに手放している球団ほど起きやすい
    if (new Rng((w.seed ^ Math.imul(p.id, 2654435761) ^ 0x2ef1) >>> 0).chance(refuseChance(w, pk.teamId))) {
      pk.refused = true;
      if (pk.teamId === w.userTeamId) pay(w, `入団を拒否された選手の契約金の戻り（${fullName(p)}）`, pk.bonus);
      else clubPay(w, pk.teamId, 'draft', pk.bonus);
      refused.push(`${w.teams.find((t) => t.id === pk.teamId)!.shortName}に${pk.ikusei ? '育成' : ''}${pk.round}位で指名された${fullName(p)}`);
      continue;
    }
    p.teamId = pk.teamId;
    p.draftTeamId = pk.teamId;
    if (pk.ikusei) startIkusei(w, p);
    else p.contract = 'roster';
    p.salary = pk.salary;
    p.level = 'farm';
    const home = d.scout[p.id]?.academy === pk.teamId;
    if (home) p.attachment = Math.max(p.attachment, ACADEMY.attachment);
    w.players.push(p);
    noteMove(w, p, pk.teamId, `${pk.ikusei ? '育成' : ''}${pk.round}位で入団${home ? '（アカデミー出身）' : ''}`);
    // シーズン後の入団なので、その年の年俸は0（翌年から全額）
    registerJoin(w, p.id, pk.teamId);
  }
  ensureNumbers(w);
  const mine = d.picks.filter((x) => x.teamId === w.userTeamId && !x.refused);
  const total = mine.reduce((s, x) => s + x.bonus, 0);
  w.season.news.unshift({
    date: w.season.postseason?.date ?? (d.firstYear ? w.season.schedule.days[0].date : w.season.schedule.days[w.season.schedule.days.length - 1].date),
    text: `ドラフトで${mine.filter((x) => !x.ikusei).length}人（育成${mine.filter((x) => x.ikusei).length}人）が入団しました。契約金の合計は${total.toLocaleString()}万円です`,
  });
  if (refused.length) w.season.news.unshift({ date: w.season.news[0].date, text: `【ドラフト】${refused.join('、')}が、入団を拒否しました` });
  // 指名されなかった候補は消える（名前は使用済みのまま）
  d.candidates = d.candidates.filter((p) => d.picks.some((x) => x.playerId === p.id));
}
