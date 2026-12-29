// 育成選手を支配下に上げる操作（ロッカーと選手のページ）
import { MIN_SALARY_ROSTER } from '../config/budget';
import { ROSTER_LIMIT } from '../config/league';
import { IKUSEI_YEARS } from '../config/growth';
import { ikuseiYears, promoteIkusei, promoteProblem } from '../core/ikusei';
import { fullName } from '../core/labels';
import type { World } from '../core/season/types';
import { rosterOf } from '../core/transfer';
import type { Player } from '../core/types';
import { moneyLabel } from './money';

/** 育成の何年目か（最長3年） */
const ikuseiLine = (w: World, p: Player) => { const n = ikuseiYears(w, p); return `　${w.offseason ? `育成で${n}年終了` : `育成${n + 1}年目`}（最長${IKUSEI_YEARS}年）`; };

/** 上げるボタン（上げられないときは理由） */
export function promoteBox(w: World, p: Player): string {
  if (p.contract !== 'ikusei' || p.teamId !== w.userTeamId) return '';
  const why = promoteProblem(w, p);
  return `<div class="pm-box small"><b>育成選手</b>　支配下 ${rosterOf(w, w.userTeamId).length}/${ROSTER_LIMIT}人${ikuseiLine(w, p)}
    ${why ? `<div class="muted">${why}</div>` : `<div class="muted">支配下に上げると、一軍に登録できるようになります。${w.offseason ? '' : 'シーズン中に上げられるのは7月31日までです。'}</div><button data-pm="${p.id}" style="width:100%;margin-top:6px">支配下に上げる</button>`}</div>`;
}
/** ボタンの動き。上げられたら done を呼ぶ */
export function bindPromote(el: HTMLElement, w: World, done: () => void): void {
  el.querySelectorAll<HTMLElement>('[data-pm]').forEach((b) => b.addEventListener('click', () => {
    const p = w.players.find((x) => x.id === Number(b.dataset.pm))!;
    if (!confirm(`${fullName(p)}を支配下に上げますか？\n年俸は${moneyLabel(Math.max(p.salary, MIN_SALARY_ROSTER))}になり、背番号も変わります。\n支配下の枠を1つ使い、シーズン中は育成に戻せません。`)) return;
    const why = promoteIkusei(w, p.id);
    if (why) return alert(why);
    done();
  }));
}
