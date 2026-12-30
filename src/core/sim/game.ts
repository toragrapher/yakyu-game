// 1試合のシミュレーション（1打席ずつ確率で進める）
import {
  ADVANCE, BUNT, CONDITION_POINTS, FATIGUE_POINTS, IN_PLAY, ORDER_FIT_SLOTS, ORDER_MISFIT_POINTS,
  PARK, PITCHES, PITCHING, PIVOT, STEAL, TACTIC_COACH, TACTIC_FIT, WEATHER, type LevelShift,
} from '../../config/balance';
import { OP_BUNT, OP_DEF, OP_HNR, OP_IBB, OP_NORMAL, OP_PH, OP_PR, OP_RATE, OP_STEAL, type OpKey } from '../../config/ops';
import type { Rng } from '../rng';
import type { FieldPos, Player, Team } from '../types';
import { defenseAt, posDrop, roleDrop } from './lineup';
import { resolvePA, type BatterEff, type ParkEff, type PitcherEff } from './pa';
import { batValue, coverPlan, defenseUpgrades, fieldOf, safeToEnter, usable } from './subs';
import { makeSummary } from './summary';
import type { BatLine, GameOptions, GameResult, GameTeam, LineupSlot, OpsLog, PitchLine, PlayEvent, PlayKind, Weather } from './types';
import { makeWeather } from './weather';

/** 塁上の走者 */
interface Runner {
  player: Player;
  line: BatLine;
  /** この走者を出した投手（失点の責任） */
  resp: number;
  earned: boolean;
  /** 代走を考え終わった */
  checked?: boolean;
}

interface Side {
  gt: GameTeam;
  lineup: LineupSlot[];
  idx: number;
  pitcher: Player;
  pLine: PitchLine;
  limit: number;
  /** 今の投手の、この登板での失点 */
  usedPitchers: Set<number>;
  usedBench: Set<number>;
  needPitcherChange: boolean;
  batLines: BatLine[];
  batMap: Map<number, BatLine>;
  pitchLines: PitchLine[];
  runs: number;
  hits: number;
  errors: number;
  line: number[];
  defense: number;
  catcherDefense: number;
  ops: OpsLog;
}

const NO_SHIFT: LevelShift = { contact: 0, power: 0, speed: 0, defense: 0, velocity: 0, control: 0, breaking: 0 };

const clampP = (x: number) => Math.max(0, Math.min(1, x));

function newBatLine(p: Player, pos: LineupSlot['pos'], order: number, sub?: BatLine['sub']): BatLine {
  return { playerId: p.id, pos, order, ...(sub ? { sub } : {}), pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, rbi: 0, r: 0, bb: 0, hbp: 0, k: 0, sb: 0, cs: 0, sh: 0, sf: 0, gidp: 0 };
}

function newPitchLine(p: Player, starter: boolean, lead: number): PitchLine {
  return { playerId: p.id, outs: 0, bf: 0, h: 0, hr: 0, bb: 0, hbp: 0, k: 0, r: 0, er: 0, pitches: 0, starter, enterLead: lead, exitLead: lead, decision: null };
}

function pitcherLimit(p: Player, starter: boolean, gt: GameTeam): number {
  const st = p.pitch?.stamina ?? 30;
  if (!starter) return PITCHING.relieverLimitBase + st * PITCHING.relieverLimitPerStamina;
  let lim = PITCHING.starterLimitBase + st * PITCHING.starterLimitPerStamina;
  if (gt.tactics.pitching === 'quickHook') lim += PITCHING.quickHook;
  if (gt.tactics.pitching === 'longStart') lim += PITCHING.longStart;
  return lim;
}

/** チームの守備力（守っている8人の平均） */
function teamDefense(lineup: LineupSlot[], gt: GameTeam, lv: LevelShift): { defense: number; catcher: number } {
  const fielders = lineup.filter((s) => s.pos !== 'DH' && s.pos !== 'P' && s.pos !== 'PH' && s.pos !== 'PR');
  let sum = 0;
  let catcher = PIVOT;
  for (const f of fielders) {
    const d = defenseAt(f.player, f.pos as FieldPos) - lv.defense;
    sum += d;
    if (f.pos === 'C') catcher = d;
  }
  let defense = fielders.length ? sum / fielders.length : PIVOT;
  if (gt.tactics.offense === 'defense') defense += TACTIC_FIT.defense.team + (gt.fit?.offense ?? 0) * TACTIC_COACH.defense;
  return { defense, catcher };
}

export function parkEffect(home: Team, w: Weather): ParkEff {
  const st = home.stadium;
  let hr = PARK.size[st.size].hr * PARK.fence[st.fence].hr * (st.terrace ? PARK.terrace.hr : 1);
  let d = PARK.size[st.size].d * PARK.fence[st.fence].d;
  let s = 1;
  if (st.turf === 'artificial') {
    s *= PARK.artificialTurf.s;
    d *= PARK.artificialTurf.d;
  }
  hr *= 1 + (w.temp - 20) * WEATHER.hrPerDegree;
  if (w.windDir === 'out') hr *= 1 + w.wind * WEATHER.hrPerWind;
  if (w.windDir === 'in') hr *= Math.max(0.5, 1 - w.wind * WEATHER.hrPerWind);
  return { hr, d, s };
}

function batterEff(p: Player, slot: number, gt: GameTeam, pos: BatLine['pos'] | 'PH', level: LevelShift): BatterEff {
  const adj = (p.condition - 3) * CONDITION_POINTS - p.fatigue * FATIGUE_POINTS;
  const misfit = p.mainPos !== 'P' && !ORDER_FIT_SLOTS[p.orderFit].includes(slot) ? ORDER_MISFIT_POINTS : 0;
  // 投手の打撃は、リーグの水準（野手の平均）とは関係しない
  const lv = p.pitch ? NO_SHIFT : level;
  const own = { contact: p.bat.contact - lv.contact, power: p.bat.power - lv.power, speed: p.bat.speed - lv.speed };
  // 代打は、途中から打つ難しさの分だけ力が落ちる（前からある、投手の打順への代打は除く）
  const cold = pos === 'PH' && !gt.lineup.some((x) => x.pos === 'P') ? OP_PH.cold : 0;
  const mark = gt.mark ?? 0;
  let contact = own.contact + adj - misfit - cold - mark;
  let power = own.power + adj - misfit - cold - mark;
  let speed = own.speed;
  const t = gt.tactics.offense;
  if (t === 'slugging' && own.power >= TACTIC_FIT.slugging.threshold) power += TACTIC_FIT.slugging.power;
  if (t === 'speed' && own.speed >= TACTIC_FIT.speed.threshold) speed += TACTIC_FIT.speed.speed;
  if (t === 'small' && own.contact >= TACTIC_FIT.small.threshold) contact += TACTIC_FIT.small.contact;
  // ヘッドコーチとの相性は、選んだ方針の能力に、出ている全員へ効く
  const fit = gt.fit?.offense ?? 0;
  if (t === 'slugging') power += fit * TACTIC_COACH.slugging;
  if (t === 'speed') speed += fit * TACTIC_COACH.speed;
  if (t === 'small') contact += fit * TACTIC_COACH.small;
  return { contact, power, speed, bats: p.bats, drop: posDrop(p, pos) };
}

/** 継投の方針の相性：「継投は早め」は救援に、「先発引っ張り」は先発に効く */
function pitchingFit(gt: GameTeam, starter: boolean): number {
  const t = gt.tactics.pitching;
  return t === 'normal' || (t === 'longStart') !== starter ? 0 : (gt.fit?.pitching ?? 0) * TACTIC_COACH[t];
}

function pitcherEff(s: Side, lv: LevelShift): PitcherEff {
  const p = s.pitcher;
  const a = p.pitch ?? { velocity: 20, control: 20, breaking: 20, stamina: 20 };
  const over = Math.max(0, s.pLine.pitches - s.limit * PITCHING.fatigueStart);
  const adj = (p.condition - 3) * CONDITION_POINTS - p.fatigue * FATIGUE_POINTS - over * PITCHING.fatiguePointsPerPitch
    + pitchingFit(s.gt, s.pLine.starter) - (s.gt.mark ?? 0);
  return { velocity: a.velocity - lv.velocity + adj, control: a.control - lv.control + adj, breaking: a.breaking - lv.breaking + adj, throws: p.throws, drop: roleDrop(p, s.pLine.starter ? 'SP' : p === s.gt.closer ? 'CL' : 'RP') };
}

export function simulateGame(rng: Rng, away: GameTeam, home: GameTeam, opts: GameOptions): GameResult {
  const weather = makeWeather(rng, home.team, opts.month, opts.night);
  const park = parkEffect(home.team, weather);
  const level = opts.level ?? NO_SHIFT;
  const speedOf = (p: Player) => p.bat.speed - (p.pitch ? 0 : level.speed);

  const makeSide = (gt: GameTeam): Side => {
    const lineup = gt.lineup.map((s) => ({ ...s }));
    const { defense, catcher } = teamDefense(lineup, gt, level);
    const pLine = newPitchLine(gt.starter, true, 0);
    const batLines: BatLine[] = [];
    const batMap = new Map<number, BatLine>();
    lineup.forEach((s, i) => {
      const bl = newBatLine(s.player, s.pos, i + 1);
      batLines.push(bl);
      batMap.set(s.player.id, bl);
    });
    return {
      gt, lineup, idx: 0, pitcher: gt.starter, pLine, limit: pitcherLimit(gt.starter, true, gt),
      usedPitchers: new Set([gt.starter.id]), usedBench: new Set(), needPitcherChange: false,
      batLines, batMap, pitchLines: [pLine], runs: 0, hits: 0, errors: 0, line: [], defense, catcherDefense: catcher, ops: {},
    };
  };
  const sides: [Side, Side] = [makeSide(away), makeSide(home)];

  /** 最後にリードが入れ替わったときの記録（勝ち・負け投手用） */
  let lastLead: { team: 0 | 1; winPitcher: number; losePitcher: number } | null = null;
  let inning = 1;
  let tie = false;

  /** 試合速報用の記録（乱数は使わないので、結果には影響しない） */
  const plays: PlayEvent[] | undefined = opts.record ? [] : undefined;
  let half: 0 | 1 = 0;
  let outs = 0;
  let bases: (Runner | null)[] = [null, null, null];
  const note = (kind: PlayKind, player?: Player, more?: Partial<PlayEvent>) => {
    if (!plays) return;
    const off = sides[half];
    plays.push({
      inning, half, kind, player: (player ?? off.lineup[off.idx].player).id, pitcher: sides[1 - half].pitcher.id, outs,
      bases: [bases[0]?.player.id ?? null, bases[1]?.player.id ?? null, bases[2]?.player.id ?? null], score: [sides[0].runs, sides[1].runs], ...more,
    });
  };

  // ---- 作戦と選手の交代 ----
  const level5 = (s: Side, k: OpKey) => s.gt.tactics.ops?.[k] ?? OP_NORMAL;
  const rateOf = (s: Side, k: OpKey) => OP_RATE[level5(s, k)];
  const count = (s: Side, k: OpKey, ok: boolean, ab?: number) => {
    const x = (s.ops[k] ??= { n: 0, ok: 0 });
    x.n++;
    if (ok) x.ok++;
    if (ab != null) x.ab = (x.ab ?? 0) + ab;
  };
  const squad = (s: Side) => ({ lineup: s.lineup, bench: s.gt.bench, used: s.usedBench });
  const refreshDefense = (s: Side) => { const d = teamDefense(s.lineup, s.gt, level); s.defense = d.defense; s.catcherDefense = d.catcher; };
  /** 控えを打順 order に入れる。退いた選手は戻れない */
  const enter = (s: Side, order: number, p: Player, pos: LineupSlot['pos'], sub: NonNullable<BatLine['sub']>): BatLine => {
    s.usedBench.add(p.id);
    s.lineup[order] = pos === 'PH' || pos === 'PR' ? { player: p, pos, field: fieldOf(s.lineup[order]) } : { player: p, pos };
    const bl = newBatLine(p, pos, order + 1, sub);
    s.batLines.push(bl);
    s.batMap.set(p.id, bl);
    return bl;
  };
  /** 守りにつく前：代打・代走の後の守備位置を決め、リードしていれば守備固めを考える */
  const setDefense = (s: Side, lead: number) => {
    const before = s.lineup.slice();
    for (const [i, p] of coverPlan(squad(s)) ?? []) {
      const pos = s.lineup[i].field!;
      if (p === s.lineup[i].player) s.lineup[i] = { player: p, pos };
      else { const out = s.lineup[i].player.id; enter(s, i, p, pos, 'def'); note('def', p, { out, pos }); }
    }
    const rate = rateOf(s, 'def');
    if (rate > 0 && inning >= OP_DEF.inning && lead >= 1 && lead <= OP_DEF.lead) {
      let left = OP_DEF.max;
      for (const [i, p, gain] of defenseUpgrades(squad(s), OP_DEF.gain)) {
        if (!left) break;
        if (s.usedBench.has(p.id) || !usable(squad(s)).includes(p) || !rng.chance(clampP(OP_DEF.base * rate * Math.min(1.5, gain / OP_DEF.full)))) continue;
        const { player, pos } = s.lineup[i];
        enter(s, i, p, pos, 'def');
        count(s, 'def', false);
        note('def', p, { out: player.id, pos });
        left--;
      }
    }
    if (before.some((x, i) => x !== s.lineup[i])) refreshDefense(s);
  };

  // ---- 継投 ----
  const availableRelievers = (s: Side) => {
    const all = [...s.gt.setup, ...(s.gt.closer ? [s.gt.closer] : []), ...s.gt.bullpen];
    return all.filter((p) => !s.usedPitchers.has(p.id));
  };

  const chooseReliever = (s: Side, lead: number): Player | null => {
    const free = (p: Player | null | undefined) => (p && !s.usedPitchers.has(p.id) ? p : null);
    const pen = s.gt.bullpen.filter((p) => !s.usedPitchers.has(p.id));
    if (inning >= 9 && lead >= 1 && lead <= 3 && free(s.gt.closer)) return s.gt.closer;
    if (inning >= 7 && inning <= 8 && lead >= 0 && lead <= 3) {
      // セットアッパーが1人だけなら、8回まで取っておく
      const su = s.gt.setup.length < 2 && inning === 7 ? null : free(s.gt.setup[inning - 7]) ?? s.gt.setup.find((p) => free(p));
      if (su) return su;
    }
    if (inning >= 10) {
      const late = s.gt.setup.find((p) => free(p)) ?? free(s.gt.closer);
      if (late && Math.abs(lead) <= 1) return late;
    }
    if (pen.length > 0) return Math.abs(lead) <= 3 ? pen[0] : pen[pen.length - 1];
    // 中継ぎがいなければ、勝ちパターンや抑えも使う
    return availableRelievers(s)[0] ?? null;
  };

  const changePitcher = (s: Side, next: Player, lead: number) => {
    s.pLine.exitLead = lead;
    s.pitcher = next;
    s.usedPitchers.add(next.id);
    s.pLine = newPitchLine(next, false, lead);
    s.pitchLines.push(s.pLine);
    s.limit = pitcherLimit(next, false, s.gt);
    s.needPitcherChange = false;
    // DHなしなら、投手（または代打）の打順に新しい投手が入る
    const slot = s.lineup.findIndex((x) => x.pos === 'P' || x.field === 'P');
    if (slot >= 0 && !opts.dh) s.lineup[slot] = { player: next, pos: 'P' };
    note('pitcher');
  };

  /** 守備側の投手を代えるか判断する */
  const considerChange = (def: Side, off: Side, atInningStart: boolean) => {
    const lead = def.runs - off.runs;
    const pl = def.pLine;
    let change = def.needPitcherChange;
    if (!change && pl.starter) {
      if (pl.pitches >= def.limit * (atInningStart ? 0.95 : 1.1)) change = true;
      else if (pl.r >= PITCHING.shelledRuns || (inning <= 4 && pl.r >= PITCHING.earlyShelledRuns)) change = true;
      else if (atInningStart && inning >= 7 && lead >= 1 && lead <= 3 && pl.pitches >= def.limit * 0.8) change = true;
      else if (atInningStart && inning >= 9 && lead >= 1 && lead <= 3 && def.gt.closer && !def.usedPitchers.has(def.gt.closer.id) && !(pl.r <= 1 && pl.pitches < def.limit * 0.85)) change = true;
    } else if (!change) {
      const blowout = Math.abs(lead) >= 4;
      if (atInningStart && pl.outs >= 3 && !(blowout && pl.pitches < def.limit)) change = true;
      else if (pl.pitches >= def.limit + 8) change = true;
      else if (!atInningStart && pl.r - 0 >= 3 && pl.outs < 3) change = true;
    }
    if (!change) return;
    const next = chooseReliever(def, lead);
    if (next) changePitcher(def, next, lead);
  };

  // ---- 得点 ----
  /** 今の半イニングで、自責点にならない状態か（失策で3アウトを逃した後） */
  let inningUnearned = false;
  const score = (off: Side, def: Side, offIdx: 0 | 1, r: Runner, rbiLine: BatLine | null) => {
    const before = off.runs - def.runs;
    off.runs++;
    off.line[off.line.length - 1]++;
    r.line.r++;
    if (rbiLine) rbiLine.rbi++;
    const pl = def.pitchLines.find((x) => x.playerId === r.resp) ?? def.pLine;
    pl.r++;
    if (r.earned && !inningUnearned) pl.er++;
    const after = off.runs - def.runs;
    if (before <= 0 && after > 0) lastLead = { team: offIdx, winPitcher: off.pitcher.id, losePitcher: r.resp };
    if (after === 0) lastLead = null;
  };

  // ---- 半イニング ----
  const playHalf = (offIdx: 0 | 1) => {
    const off = sides[offIdx];
    const def = sides[offIdx === 0 ? 1 : 0];
    off.line.push(0);
    half = offIdx;
    outs = 0;
    bases = [null, null, null];
    note('half');
    setDefense(def, def.runs - off.runs);
    considerChange(def, off, true);
    /** 失策がなければ取れていたアウトの数。アウト数との合計が3以上になった後の得点は自責点にしない */
    let errorOuts = 0;
    const walkoff = () => offIdx === 1 && inning >= 9 && off.runs > def.runs;
    inningUnearned = false;
    const addOut = (n = 1) => {
      outs += n;
      def.pLine.outs += n;
      if (outs + errorOuts >= 3) inningUnearned = true;
    };

    while (outs < 3) {
      if (outs > 0 || bases.some((b) => b)) considerChange(def, off, false);

      // 代走：追う終盤に、足の遅い走者を、足の速い控えに代える
      const behind = def.runs - off.runs;
      if (rateOf(off, 'pr') > 0 && inning >= OP_PR.inning && behind >= 0 && behind <= OP_PR.behind) {
        const at = bases[2] ? -1 : bases[1] ? 1 : bases[0] ? 0 : -1;
        const r = at >= 0 ? bases[at] : null;
        const order = r ? off.lineup.findIndex((x) => x.player.id === r.player.id) : -1;
        if (r && order >= 0 && !r.checked && !r.player.pitch && r.player.bat.speed <= OP_PR.maxSpeed) {
          // 1人の走者について考えるのは1回だけ
          r.checked = true;
          const fast = usable(squad(off)).sort((a, b) => b.bat.speed - a.bat.speed)[0];
          if (fast && fast.bat.speed - r.player.bat.speed >= OP_PR.gain && rng.chance(clampP(OP_PR.base * rateOf(off, 'pr'))) && safeToEnter(squad(off), order, fast, 'PR')) {
            const line = enter(off, order, fast, 'PR', 'pr');
            bases[at] = { player: fast, line, resp: r.resp, earned: r.earned, checked: true };
            count(off, 'pr', false);
            note('pr', fast, { out: r.player.id });
          }
        }
      }

      // 盗塁
      const stealer = bases[0] && !bases[1] ? 0 : bases[1] && !bases[2] && outs < 2 ? 1 : -1;
      if (stealer >= 0) {
        const r = bases[stealer]!;
        const spd = speedOf(r.player) - posDrop(r.player, r.line.pos);
        const up = Math.max(0, level5(off, 'steal') - OP_NORMAL);
        if (rateOf(off, 'steal') > 0 && spd >= STEAL.minSpeed + up * OP_STEAL.minSpeedPerLevel) {
          const t = off.gt.tactics.offense;
          const tm = t === 'speed' ? STEAL.speedTactic : t === 'small' ? STEAL.smallTactic : t === 'slugging' ? STEAL.sluggingTactic : 1;
          let p = STEAL.attemptBase * Math.exp((STEAL.attemptElasticity * (spd - PIVOT)) / 10) * tm * rateOf(off, 'steal');
          if (stealer === 1) p *= STEAL.thirdFactor;
          if (rng.chance(p)) {
            const succ = clampP(STEAL.successBase + (spd - PIVOT) * STEAL.successPerSpeed + (def.catcherDefense - PIVOT) * STEAL.successPerCatcher + up * OP_STEAL.alertPerLevel);
            bases[stealer] = null;
            if (rng.chance(succ)) {
              bases[stealer + 1] = r;
              r.line.sb++;
              count(off, 'steal', true);
              note('SB', r.player);
            } else {
              r.line.cs++;
              count(off, 'steal', false);
              addOut();
              note('CS', r.player);
              if (outs >= 3) break;
            }
          }
        }
      }

      // 代打（DHなしで投手の打順）
      let slot = off.lineup[off.idx];
      if (!opts.dh && slot.pos === 'P') {
        const tired = off.pLine.pitches >= off.limit * 0.85;
        if (rateOf(off, 'ph') > 0 && (inning >= PITCHING.pinchHitInning || tired) && availableRelievers(off).length > 0) {
          const ph = usable(squad(off))[0];
          if (ph) {
            const out = slot.player.id;
            enter(off, off.idx, ph, 'PH', 'ph');
            slot = off.lineup[off.idx];
            off.needPitcherChange = true;
            note('ph', ph, { out });
          }
        }
      }
      // 代打：終盤に追う場面で、打力の落ちる打順に、打てる控えを送る
      if (rateOf(off, 'ph') > 0 && inning >= OP_PH.inning && behind >= 0 && behind <= OP_PH.behind && slot.pos !== 'P' && slot.pos !== 'PH') {
        // 今の投手と反対の手で打つ選手は、少し有利に見る
        const now = (p: Player) => batValue(p) + (p.bats === 'S' || p.bats !== def.pitcher.throws ? OP_PH.platoon : 0);
        const ph = usable(squad(off)).sort((a, b) => now(b) - now(a))[0];
        const gain = ph ? now(ph) - OP_PH.cold - now(slot.player) : -99;
        if (gain >= OP_PH.gain[level5(off, 'ph')] && rng.chance(clampP(OP_PH.base * rateOf(off, 'ph'))) && safeToEnter(squad(off), off.idx, ph, 'PH')) {
          const out = slot.player.id;
          enter(off, off.idx, ph, 'PH', 'ph');
          slot = off.lineup[off.idx];
          note('ph', ph, { out });
        }
      }
      const batter = slot.player;
      let bl = off.batMap.get(batter.id);
      if (!bl) {
        bl = newBatLine(batter, slot.pos, off.idx + 1);
        off.batLines.push(bl);
        off.batMap.set(batter.id, bl);
      }
      const be = batterEff(batter, off.idx, off.gt, slot.pos, level);
      const runnerOf = (earned = true): Runner => ({ player: batter, line: bl!, resp: def.pitcher.id, earned });
      off.idx = (off.idx + 1) % 9;
      const pl = def.pLine;
      pl.bf++;
      bl.pa++;
      /** 代打の最初の打席か（代打の成績に数える） */
      const asPh = slot.pos === 'PH' && bl.sub === 'ph' && bl.pa === 1;

      // 敬遠：1点を争う終盤、一塁が空いて得点圏に走者がいるとき、次の打者よりはっきり強い打者を歩かせる
      let ibb = false;
      if (rateOf(def, 'ibb') > 0 && inning >= OP_IBB.inning && Math.abs(behind) <= OP_IBB.close && !bases[0] && (bases[1] || bases[2]) && !batter.pitch) {
        const gap = batValue(batter) - batValue(off.lineup[off.idx].player);
        ibb = gap >= OP_IBB.gain && rng.chance(clampP(OP_IBB.base * rateOf(def, 'ibb') * Math.min(1.5, gap / OP_IBB.full)));
        if (ibb) count(def, 'ibb', false);
      }

      // 送りバント
      const moreBunt = Math.max(0, level5(off, 'bunt') - OP_NORMAL);
      const close = Math.abs(off.runs - def.runs) <= 2;
      const buntSituation = outs === 0 && (bases[0] || bases[1]) && !bases[2] && close;
      const pitcherBunt = slot.pos === 'P' && outs < 2 && (bases[0] || bases[1]) && !bases[2];
      let buntP = 0;
      const buntLimit = BUNT.maxPower + moreBunt * OP_BUNT.maxPowerPerLevel;
      if (ibb || rateOf(off, 'bunt') === 0) buntP = 0;
      else if (pitcherBunt) buntP = BUNT.pitcher;
      else if (buntSituation && slot.pos !== 'PH' && be.power <= buntLimit) {
        const t = off.gt.tactics.offense;
        buntP = t === 'small' ? BUNT.smallTactic : t === 'slugging' ? BUNT.normal * 0.2 : BUNT.normal;
        buntP = Math.min(OP_BUNT.max, buntP * rateOf(off, 'bunt') * Math.max(OP_BUNT.range[0], Math.min(OP_BUNT.range[1], (buntLimit - be.power) / OP_BUNT.weak)));
      }
      if (buntP > 0 && rng.chance(buntP)) {
        pl.pitches += PITCHES.bunt;
        const made = rng.chance(BUNT.success);
        count(off, 'bunt', made);
        if (made) {
          bl.sh++;
          addOut();
          if (bases[1]) { bases[2] = bases[1]; bases[1] = null; }
          if (bases[0]) { bases[1] = bases[0]; bases[0] = null; }
          note('SH', batter);
        } else {
          bl.ab++;
          addOut();
          // 先の走者がアウト、打者は一塁へ
          if (bases[1]) bases[1] = null;
          else bases[0] = null;
          bases[0] = runnerOf();
          note('BF', batter);
        }
        continue;
      }

      // エンドラン：一塁走者が走り、打者はどんな球でも打ちにいく
      const r0 = bases[0];
      const hnr = !!r0 && !bases[1] && !bases[2] && outs < 2 && slot.pos !== 'P' && be.contact >= OP_HNR.contact && speedOf(r0.player) - posDrop(r0.player, r0.line.pos) >= OP_HNR.speed
        && Math.abs(behind) <= OP_HNR.close && rateOf(off, 'hnr') > 0 && rng.chance(OP_HNR.base * rateOf(off, 'hnr'));
      if (hnr) be.power += OP_HNR.power;
      const res = ibb ? 'BB' : resolvePA(rng, be, pitcherEff(def, level), def.defense, park);
      const pc = res === 'K' ? PITCHES.K : res === 'BB' ? PITCHES.BB : res === 'HBP' ? PITCHES.HBP : PITCHES.inPlay;
      if (!ibb) pl.pitches += Math.max(1, Math.round(rng.normal(pc, PITCHES.sd)));
      const spdAdj = (r: Runner) => (speedOf(r.player) - posDrop(r.player, r.line.pos) - PIVOT) * ADVANCE.perSpeed;
      const twoOut = outs === 2 ? 0.15 : 0;

      let what: PlayKind = res === 'OUT' ? 'GO' : res;
      switch (res) {
        case 'K':
          bl.ab++; bl.k++; pl.k++;
          addOut();
          break;
        case 'BB':
        case 'HBP': {
          if (res === 'BB') { bl.bb++; pl.bb++; } else { bl.hbp++; pl.hbp++; }
          if (bases[0]) {
            if (bases[1]) {
              if (bases[2]) score(off, def, offIdx, bases[2], bl);
              bases[2] = bases[1];
            }
            bases[1] = bases[0];
          }
          bases[0] = runnerOf();
          break;
        }
        case 'S': {
          bl.ab++; bl.h++; pl.h++; off.hits++;
          const [r1, r2, r3] = bases;
          bases[0] = runnerOf(); bases[1] = null; bases[2] = null;
          if (r3) score(off, def, offIdx, r3, bl);
          if (r2) {
            if (rng.chance(clampP(ADVANCE.singleSecondScores + spdAdj(r2) + twoOut))) score(off, def, offIdx, r2, bl);
            else bases[2] = r2;
          }
          if (r1) {
            if (!bases[2] && rng.chance(clampP(ADVANCE.singleFirstToThird + spdAdj(r1) + twoOut + (hnr ? OP_HNR.advance : 0)))) bases[2] = r1;
            else bases[1] = r1;
          }
          break;
        }
        case 'D': {
          bl.ab++; bl.h++; bl.d++; pl.h++; off.hits++;
          const [r1, r2, r3] = bases;
          bases[0] = null; bases[1] = runnerOf(); bases[2] = null;
          if (r3) score(off, def, offIdx, r3, bl);
          if (r2) score(off, def, offIdx, r2, bl);
          if (r1) {
            if (rng.chance(clampP(ADVANCE.doubleFirstScores + spdAdj(r1) + twoOut + (hnr ? OP_HNR.advance : 0)))) score(off, def, offIdx, r1, bl);
            else bases[2] = r1;
          }
          break;
        }
        case 'T': {
          bl.ab++; bl.h++; bl.t++; pl.h++; off.hits++;
          for (const r of bases) if (r) score(off, def, offIdx, r, bl);
          bases[0] = null; bases[1] = null; bases[2] = runnerOf();
          break;
        }
        case 'HR': {
          bl.ab++; bl.h++; bl.hr++; pl.h++; pl.hr++; off.hits++;
          for (const r of bases) if (r) score(off, def, offIdx, r, bl);
          bases[0] = null; bases[1] = null; bases[2] = null;
          score(off, def, offIdx, runnerOf(), bl);
          break;
        }
        case 'OUT': {
          bl.ab++;
          const errP = IN_PLAY.error * Math.exp((IN_PLAY.errorElasticity * (def.defense - PIVOT)) / 10);
          if (rng.chance(errP)) {
            // 失策：打者は一塁へ、走者は1つずつ進む（打点なし）
            what = 'E';
            def.errors++;
            errorOuts++;
            if (outs + errorOuts >= 3) inningUnearned = true;
            const [r1, r2, r3] = bases;
            if (r3) score(off, def, offIdx, r3, null);
            bases[2] = r2; bases[1] = r1; bases[0] = runnerOf(false);
            break;
          }
          const ground = rng.chance(clampP(IN_PLAY.groundBase + IN_PLAY.groundPerPower * (be.power - PIVOT)));
          if (ground) {
            const dpP = clampP(IN_PLAY.doublePlay + IN_PLAY.doublePlayPerSpeed * (be.speed - (be.drop ?? 0) - PIVOT) + IN_PLAY.doublePlayPerDefense * (def.defense - PIVOT));
            if (bases[0] && outs < 2 && !hnr && rng.chance(dpP)) {
              what = 'GDP';
              bl.gidp++;
              bases[0] = null;
              addOut(2);
              if (outs < 3) {
                if (bases[2]) { score(off, def, offIdx, bases[2], null); bases[2] = null; }
                if (bases[1]) { bases[2] = bases[1]; bases[1] = null; }
              }
              break;
            }
            const outsBefore = outs;
            addOut();
            if (outs >= 3) break;
            // 打者は一塁でアウト。押し出される走者は必ず進み、そうでない走者は確率で進む
            const [r1, r2, r3] = bases;
            const force2 = !!r1;
            const force3 = force2 && !!r2;
            bases[0] = null;
            if (r3 && (force3 || (outsBefore < 2 && rng.chance(IN_PLAY.groundScore)))) { score(off, def, offIdx, r3, bl); bases[2] = null; }
            if (r2 && !bases[2] && (force2 || rng.chance(IN_PLAY.advanceOnOut))) { bases[2] = r2; bases[1] = null; }
            if (r1) bases[1] = r1;
          } else {
            what = 'FO';
            const outsBefore = outs;
            addOut();
            if (outs >= 3) break;
            if (bases[2] && outsBefore < 2 && rng.chance(IN_PLAY.sacFly)) {
              what = 'SF';
              bl.ab--; bl.sf++;
              score(off, def, offIdx, bases[2], bl);
              bases[2] = null;
            }
            if (bases[1] && !bases[2] && rng.chance(IN_PLAY.advanceOnOut * 0.6)) { bases[2] = bases[1]; bases[1] = null; }
          }
          break;
        }
      }
      if (asPh) count(off, 'ph', res === 'S' || res === 'D' || res === 'T' || res === 'HR', bl.ab);
      note(what, batter, ibb ? { ibb } : hnr ? { hnr } : undefined);
      if (hnr) {
        // 三振なら、走っていた走者は二塁で刺されやすい
        let kept = what !== 'GDP';
        if (what === 'K' && outs < 3 && bases[0] === r0) {
          const spd = speedOf(r0!.player) - posDrop(r0!.player, r0!.line.pos);
          kept = rng.chance(clampP(STEAL.successBase + OP_HNR.caught + (spd - PIVOT) * STEAL.successPerSpeed + (def.catcherDefense - PIVOT) * STEAL.successPerCatcher));
          bases[0] = null;
          if (kept) { bases[1] = r0; r0!.line.sb++; note('SB', r0!.player); }
          else { r0!.line.cs++; addOut(); note('CS', r0!.player); }
        } else if (what === 'K' || what === 'FO') kept = false;
        count(off, 'hnr', kept);
      }
      if (walkoff()) return;
    }
  };

  // ---- 試合の進行 ----
  for (;;) {
    playHalf(0);
    if (inning >= 9 && sides[1].runs > sides[0].runs) {
      sides[1].line.push(NaN); // 9回裏なし
      break;
    }
    playHalf(1);
    if (inning >= 9 && sides[0].runs !== sides[1].runs) break;
    if (inning >= PITCHING.maxInnings) {
      tie = true;
      break;
    }
    inning++;
  }

  // 代走の成功：代わった走者がかえった数
  for (const s of sides) if (s.ops.pr) s.ops.pr.ok = s.batLines.filter((b) => b.sub === 'pr' && b.r > 0).length;

  // ---- 勝敗・セーブ・ホールド ----
  for (const [i, s] of sides.entries()) {
    const other = sides[1 - i];
    s.pLine.exitLead = s.runs - other.runs;
  }
  let win: number | null = null;
  let loss: number | null = null;
  let save: number | null = null;
  const ll = lastLead as { team: 0 | 1; winPitcher: number; losePitcher: number } | null;
  if (!tie && ll) {
    const ws = sides[ll.team];
    win = ll.winPitcher;
    const starterLine = ws.pitchLines[0];
    if (win === starterLine.playerId && starterLine.outs < PITCHING.starterWinOuts && ws.pitchLines.length > 1) {
      win = ws.pitchLines[1].playerId;
    }
    loss = ll.losePitcher;
    const last = ws.pitchLines[ws.pitchLines.length - 1];
    if (last.playerId !== win && !last.starter && last.enterLead > 0 && (last.enterLead <= 3 || last.outs >= 9)) save = last.playerId;
  }
  for (const s of sides) {
    for (const pl of s.pitchLines) {
      if (pl.playerId === win) pl.decision = 'W';
      else if (pl.playerId === loss) pl.decision = 'L';
      else if (pl.playerId === save) pl.decision = 'S';
      else if (!pl.starter && pl.enterLead >= 1 && pl.enterLead <= 3 && pl.exitLead > 0 && pl.outs >= 1 && pl !== s.pitchLines[s.pitchLines.length - 1]) pl.decision = 'H';
    }
  }

  const homeLine: (number | null)[] = sides[1].line.map((x) => (Number.isNaN(x) ? null : x));
  const result: GameResult = {
    awayId: away.team.id,
    homeId: home.team.id,
    score: [sides[0].runs, sides[1].runs],
    hits: [sides[0].hits, sides[1].hits],
    errors: [sides[0].errors, sides[1].errors],
    line: [sides[0].line, homeLine],
    tie,
    batting: [sides[0].batLines, sides[1].batLines],
    pitching: [sides[0].pitchLines, sides[1].pitchLines],
    win,
    loss,
    save,
    weather,
    dh: opts.dh,
    winReasons: [],
    loseReasons: [],
    ops: [sides[0].ops, sides[1].ops],
  };
  if (plays) result.plays = plays;
  const sm = makeSummary(result, away, home);
  result.winReasons = sm.win;
  result.loseReasons = sm.lose;
  return result;
}
