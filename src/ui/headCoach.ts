// ヘッドコーチと采配の相性の表示（ロッカーの采配、メインの案内、コーチの一覧）
import { OFFENSE_NAME, PITCHING_NAME, STYLE_EFFECT, type HeadStyle } from '../config/tactics';
import type { Coach, World } from '../core/season/types';
import { fitOf, headOf, isPitchingStyle, matchTactics, styleName } from '../core/tactics';
import { app } from './app';
import { esc, rankBadge } from './common';

const mine = (w: World) => w.season.settings[w.userTeamId].tactics;

/** 今の采配との相性を1行で */
function fitLine(w: World, head: Coach): string {
  const t = mine(w);
  const f = fitOf(head, t);
  const v = f.offense + f.pitching;
  const pitching = isPitchingStyle(head.style!);
  const now = pitching ? t.pitching : t.offense;
  const name = pitching ? PITCHING_NAME[t.pitching] : OFFENSE_NAME[t.offense];
  if (v > 0) return `<span class="fit good">◎ 合っている</span> 「${name}」で${STYLE_EFFECT[head.style!]}が上がっています`;
  if (v < 0) return `<span class="fit bad">× 合っていない</span> 「${name}」で${STYLE_EFFECT[now as HeadStyle]}が下がっています`;
  return `<span class="fit">－ 影響なし</span> ${pitching ? '継投' : '攻撃'}の方針が「標準」です`;
}

/** ロッカーの方針タブに出すカード */
export function headCard(w: World): string {
  const h = headOf(w);
  if (!h?.style) return '<div class="card"><b>ヘッドコーチ</b><p class="small">空いています。采配との相性はありません。ストーブリーグの間に「球団」→「コーチ・育成」で雇えます。</p></div>';
  return `<div class="card"><b>ヘッドコーチ　${esc(h.name)}</b><p class="small">指導力${rankBadge(h.skill)}　得意な方針：<b>${styleName(h.style)}</b></p><p class="small">${fitLine(w, h)}</p>
    <p class="muted small">得意な方針を選ぶと、一軍の選手の力が少し上がります。同じ種類（攻撃・継投）の別の方針を選ぶと下がります。「標準」なら変わりません。</p></div>`;
}

/** 方針の選択肢に付ける印 */
export function fitMark(w: World, v: string): string {
  const h = headOf(w);
  if (!h?.style || v === 'normal') return '';
  const same = isPitchingStyle(v as HeadStyle) === isPitchingStyle(h.style);
  return !same ? '' : v === h.style ? '　◎' : '　×';
}

/** メインの案内：采配がヘッドコーチの得意な方針になっていないとき、1人につき1回だけ聞く */
export function headNotice(w: World): string {
  const h = headOf(w);
  if (!h?.style || w.offseason || w.season.finished || w.headSeen === h.id) return '';
  const t = mine(w);
  const m = matchTactics(t, h.style);
  if (m.offense === t.offense && m.pitching === t.pitching) return '';
  return `<div class="card rq-card"><b>ヘッドコーチ　${esc(h.name)}</b><p class="small">「${styleName(h.style)}」の野球なら、選手の力をもっと引き出せます。采配を任せてもらえませんか？</p>
    <p class="small">${fitLine(w, h)}</p>
    <button data-head="yes" style="width:100%;margin-top:6px">采配を「${styleName(h.style)}」にする</button><button class="sub" data-head="no" style="width:100%;margin-top:6px">今の采配のままにする</button>
    <p class="muted small">後からでも「ロッカー」→「方針」で変えられます。</p></div>`;
}
export function bindHeadNotice(el: HTMLElement, w: World): void {
  el.querySelectorAll<HTMLElement>('[data-head]').forEach((b) => b.addEventListener('click', () => {
    const h = headOf(w);
    if (app.busy || !h?.style) return;
    if (b.dataset.head === 'yes') w.season.settings[w.userTeamId].tactics = matchTactics(mine(w), h.style);
    w.headSeen = h.id;
    app.refresh();
  }));
}
