// 試合後の「勝因・敗因」の文を作る
import { MARK_NOTE_AT } from '../../config/mark';
import { OFFENSE_NAME, PITCHING_NAME } from '../../config/tactics';
import { shortName } from '../labels';
import type { Player } from '../types';
import type { BatLine, GameResult, GameTeam, PitchLine } from './types';

const ip = (outs: number) => `${Math.floor(outs / 3)}回${outs % 3 ? `${outs % 3}/3` : ''}`;

/** 采配がはまったこと（自球団だけ）。ヘッドコーチの得意な方針なら、その名前も添える */
function tacticWin(r: GameResult, gt: GameTeam, w: number): string | null {
  if (!gt.own) return null;
  const sum = (k: 'hr' | 'sb' | 'sh') => r.batting[w].reduce((s, b) => s + b[k], 0);
  const by = (fit: number | undefined, name: string) => `${(fit ?? 0) > 0 && gt.headName ? `${gt.headName.split(' ')[0]}ヘッドコーチ得意の` : ''}「${name}」`;
  const { offense: t, pitching: p } = gt.tactics;
  const off = by(gt.fit?.offense, OFFENSE_NAME[t]);
  if (t === 'slugging' && sum('hr') >= 2) return `${off}がはまり${sum('hr')}本塁打`;
  if (t === 'speed' && sum('sb') >= 2) return `${off}が効き盗塁${sum('sb')}`;
  if (t === 'small' && sum('sh') >= 2) return `${off}で送りバント${sum('sh')}つを得点につなげた`;
  if (t === 'defense' && r.errors[w] === 0 && r.score[1 - w] <= 2) return `${off}で無失策・${r.score[1 - w]}失点`;
  const pit = by(gt.fit?.pitching, PITCHING_NAME[p]);
  const [st, ...pen] = r.pitching[w];
  if (p === 'quickHook' && pen.reduce((s, x) => s + x.outs, 0) >= 9 && pen.every((x) => x.r === 0)) return `${pit}がはまり、救援陣が無失点`;
  if (p === 'longStart' && st.outs >= 21 && st.r <= 3) return `${pit}に先発が${ip(st.outs)}で応えた`;
  return null;
}

/** 采配とヘッドコーチが合わず、裏目に出たこと（自球団だけ） */
function tacticLose(r: GameResult, gt: GameTeam, l: number): string | null {
  if (!gt.own || !gt.headName) return null;
  const { offense: t, pitching: p } = gt.tactics;
  const who = `${gt.headName.split(' ')[0]}ヘッドコーチの得意な方針と合わず`;
  const sum = (k: 'hr' | 'sb') => r.batting[l].reduce((s, b) => s + b[k], 0);
  if ((gt.fit?.offense ?? 0) < 0) {
    if (t === 'slugging' && sum('hr') === 0) return `「${OFFENSE_NAME[t]}」が${who}、本塁打なし`;
    if (t === 'speed' && sum('sb') === 0) return `「${OFFENSE_NAME[t]}」が${who}、盗塁なし`;
    if (t === 'small' && r.score[l] <= 2) return `「${OFFENSE_NAME[t]}」が${who}、${r.score[l]}得点`;
    if (t === 'defense' && r.errors[l] >= 1) return `「${OFFENSE_NAME[t]}」が${who}、失策${r.errors[l]}`;
  }
  const [st, ...pen] = r.pitching[l];
  if ((gt.fit?.pitching ?? 0) < 0) {
    const pr = pen.reduce((s, x) => s + x.r, 0);
    if (p === 'quickHook' && pr >= 2) return `「${PITCHING_NAME[p]}」が${who}、救援陣が${pr}失点`;
    if (p === 'longStart' && st.r >= 4) return `「${PITCHING_NAME[p]}」が${who}、先発が${st.r}失点`;
  }
  return null;
}

const playersOf = (gt: GameTeam): Player[] => [...gt.lineup.map((s) => s.player), ...gt.bench, gt.starter, ...gt.setup, ...(gt.closer ? [gt.closer] : []), ...gt.bullpen];

/** 選手の短い名前（同じ姓の選手がチームにいれば、名も足す） */
function nameOf(gt: GameTeam, id: number): string {
  const all = playersOf(gt);
  const p = all.find((x) => x.id === id);
  return p ? shortName(p, all) : '?';
}

/** 打者の活躍度（大まかな点数） */
function batScore(b: BatLine): number {
  return b.h + b.d + b.t * 2 + b.hr * 3 + b.rbi * 1.2 + b.bb * 0.5 + b.sb * 0.5;
}

function bestBatter(lines: BatLine[]): BatLine | null {
  let best: BatLine | null = null;
  for (const b of lines) if (!best || batScore(b) > batScore(best)) best = b;
  return best && batScore(best) >= 3 ? best : null;
}

function batText(gt: GameTeam, b: BatLine): string {
  const parts = [`${b.ab}打数${b.h}安打`];
  if (b.hr) parts.push(`${b.hr}本塁打`);
  if (b.rbi) parts.push(`${b.rbi}打点`);
  return `${nameOf(gt, b.playerId)}が${parts.join('')}`;
}

function starterText(gt: GameTeam, p: PitchLine): string {
  const who = `先発${nameOf(gt, p.playerId)}が`;
  if (p.outs < 3) return `${who}1回もたずに${p.r}失点`;
  return `${who}${ip(p.outs)}を投げ${p.r}失点`;
}

/** 勝ったチーム自身の勝因と、負けたチーム自身の敗因（引き分けならどちらも空） */
export function makeSummary(r: GameResult, away: GameTeam, home: GameTeam): { win: string[]; lose: string[] } {
  if (r.tie) return { win: [], lose: [] };
  const w = r.score[1] > r.score[0] ? 1 : 0;
  const l = 1 - w;
  const wt = w === 1 ? home : away;
  const lt = l === 1 ? home : away;

  // 勝因（勝ったチームのこと）
  const reasons: string[] = [];
  const wStarter = r.pitching[w][0];
  if (wStarter.outs >= 18 && wStarter.r <= 2) reasons.push(`${starterText(wt, wStarter)}の好投`);
  const hero = bestBatter(r.batting[w]);
  if (hero) reasons.push(batText(wt, hero));
  const tw = tacticWin(r, wt, w);
  // 得意な方針がはまったときは、2つ目までに入れて必ず出す
  if (tw) reasons.splice((wt.fit?.offense ?? 0) > 0 || (wt.fit?.pitching ?? 0) > 0 ? 1 : reasons.length, 0, tw);
  // 上位球団をマークした対策（自球団だけ）
  if (wt.own && (lt.mark ?? 0) >= MARK_NOTE_AT) reasons.push(`上位の${lt.team.shortName}を研究した対策が効いた`);
  if (r.save) reasons.push(`抑えの${nameOf(wt, r.save)}が逃げ切り`);
  if (reasons.length === 0) reasons.push(`${r.hits[w]}安打で${r.score[w]}点`);

  // 敗因（負けたチームのこと）
  const lose: string[] = [];
  const lStarter = r.pitching[l][0];
  if (lStarter.r >= 4) lose.push(starterText(lt, lStarter));
  const tl = tacticLose(r, lt, l);
  if (tl) lose.push(tl);
  if (lt.own && (lt.mark ?? 0) >= MARK_NOTE_AT && r.score[l] <= 3) lose.push(`上位球団としてマークされ、${r.score[l]}点に抑えられた`);
  if (r.errors[l] >= 2) lose.push(`失策${r.errors[l]}`);
  const lh = r.hits[l];
  if (lh <= 5) lose.push(`打線が${lh}安打に抑えられた`);
  const lGidp = r.batting[l].reduce((s, b) => s + b.gidp, 0);
  if (lGidp >= 2) lose.push(`併殺打${lGidp}`);
  if (r.loss) {
    const lp = r.pitching[l].find((p) => p.playerId === r.loss);
    if (lose.length === 0 && lp) lose.push(`${nameOf(lt, r.loss)}が勝ち越しを許した`);
  }
  if (lose.length === 0) lose.push(`${lh}安打で${r.score[l]}点にとどまった`);
  return { win: [`勝因：${reasons.slice(0, 2).join('。')}。`], lose: [`敗因：${lose.slice(0, 2).join('。')}。`] };
}

/** あるチームから見た試合の要約：勝てば勝因だけ、負ければ敗因だけ。teamId がなければ勝因だけ */
export function summaryFor(r: GameResult, teamId: number | null): string[] {
  if (r.tie) return ['引き分け。'];
  const winnerId = r.score[1] > r.score[0] ? r.homeId : r.awayId;
  if (teamId == null || (teamId !== r.awayId && teamId !== r.homeId)) return r.winReasons;
  return teamId === winnerId ? r.winReasons : r.loseReasons;
}
