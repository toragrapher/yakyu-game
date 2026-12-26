// 日を飛ばしたあとのまとめの画面
import { dateLabel } from '../core/season/dates';
import type { SkipSummary } from '../core/skipSummary';
import { app } from './app';
import { esc } from './common';
import { fanTable } from './fanCard';
import { marksHtml, resultBadge } from './talkResult';
import { moneyLabel, moneyShort } from './money';
import { openReinforceTab } from './reinforce';

const signed = (v: number) => `<b class="${v < 0 ? 'lose' : v > 0 ? 'win' : 'muted'}">${v > 0 ? '+' : ''}${moneyShort(v)}</b>`;
const SHOWN = 5;
/** 一覧（多ければ、残りは開いて見る） */
const list = (title: string, items: string[], cls = '') => (items.length ? `<h2>${title}（${items.length}）</h2><div class="card small ${cls}">${items.slice(0, SHOWN).map((t) => `<div>${esc(t)}</div>`).join('')}
  ${items.length > SHOWN ? `<details><summary>残り${items.length - SHOWN}件</summary>${items.slice(SHOWN).map((t) => `<div>${esc(t)}</div>`).join('')}</details>` : ''}</div>` : '');

/** まとめを出す。reason は途中で止まった理由 */
export function showSkipSummary(s: SkipSummary, reason = ''): void {
  document.querySelector('.sk-over')?.remove();
  const { w, l, t } = s.record;
  const [r0, r1] = s.rank;
  const move = r1 < r0 ? `<span class="up">▲${r0 - r1}</span>` : r1 > r0 ? `<span class="down">▼${r1 - r0}</span>` : '<span class="muted">変わらず</span>';
  // 試合のないオフは、動いたものだけを出す
  const moved = w + l + t > 0 || s.balance[0] !== s.balance[1];
  const fanTotal = s.fans.to[0] + s.fans.to[1] - s.fans.from[0] - s.fans.from[1];
  const man = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString()}`;
  const quiet = !moved && !s.fans.rows.length && !(s.offers + s.replies.length + s.ups.length + s.downs.length + s.injuries.length + s.moves.length + s.others.length + s.feats.length + s.turns.length + s.fa.length);
  const root = document.createElement('div');
  root.className = 'lv sk-over';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'この間のまとめ');
  root.innerHTML = `<div class="lv-in"><h1>この間のまとめ</h1>
    <p class="small muted" style="margin:0 0 6px">${dateLabel(s.from)} 〜 ${dateLabel(s.to)}</p>
    ${reason ? `<p class="sk-stop">${esc(reason)}</p>` : ''}
    <div class="lv-log">
      ${w + l + t ? `<div class="tiles sk-tiles">
        <div class="tile"><div class="tile-k">勝敗</div><div class="tile-v">${w}勝${l}敗${t ? `(${t})` : ''}</div><div class="small muted">${w + l ? `勝率${(w / (w + l)).toFixed(3).replace(/^0/, '')}` : '試合なし'}</div></div>
        <div class="tile"><div class="tile-k">順位</div><div class="tile-v">${r0 === r1 ? '' : `${r0}→`}${r1}位</div><div class="small">${move}</div><div class="small muted">${r1 === 1 ? '首位' : `首位と${s.gb.toFixed(1)}差`}</div></div>
        <div class="tile"><div class="tile-k">ファン</div><div class="tile-v">${fanTotal >= 0 ? '+' : '−'}${(Math.abs(fanTotal) / 10000).toFixed(1)}万人</div><div class="sk-fan muted">コア ${man(s.fans.to[0] - s.fans.from[0])}<br>ライト ${man(s.fans.to[1] - s.fans.from[1])}</div></div>
      </div>` : ''}
      ${moved ? `<h2>収支</h2><div class="card"><table class="box"><tr><th>試合</th><th>選手の年俸</th><th>そのほか</th><th>合計</th></tr>
        <tr><td>${signed(s.money.game)}</td><td>${signed(s.money.salary)}</td><td>${signed(s.money.other)}</td><td>${signed(s.balance[1] - s.balance[0])}</td></tr></table>
        <p class="small">資金 ${moneyLabel(s.balance[0])} → <b>${moneyLabel(s.balance[1])}</b></p></div>` : ''}
      ${quiet ? '<div class="card"><p>この間に、大きな動きはありませんでした。</p></div>' : ''}
      ${s.offers ? `<h2>トレードの打診</h2><div class="card"><p class="small">${s.offers}件の打診が届いています。月が替わると取り下げられます。</p><button data-sk-go="trade" style="width:100%">打診を見る（補強）</button></div>` : ''}
      ${s.replies.length ? `<h2>交渉の回答（${s.replies.length}）</h2><div class="card small">${s.replies.map((r) => `<div class="sk-reply"><div><b>${esc(r.name)}</b> ${resultBadge(app.world!, r)}</div><div>${esc(r.message)}</div>${marksHtml(r.marks)}</div>`).join('')}<button data-sk-go="${s.replies[0].kind === 'foreign' ? 'foreign' : 'market'}" style="width:100%;margin-top:6px">交渉の画面へ（補強）</button></div>` : ''}
      ${s.fans.rows.length ? `<h2>ファンの動き</h2><div class="card">${fanTable(s.fans.from, s.fans.to, s.fans.rows)}${s.fans.moveSoon ? `<p class="muted small">ライト層からコア層への移行は、年度を締めるときにまとめて起きます（今のライト層なら約${s.fans.moveSoon.toLocaleString()}人）。</p>` : ''}</div>` : ''}
      ${list('選手の話題', s.turns, 'sk-feat')}${list('達成した記録', s.feats, 'sk-feat')}${list('伸びた選手', s.ups, 'sk-up')}${list('衰えた選手', s.downs, 'sk-down')}
      ${list('ほかの選手の行き先', s.fa)}${list('故障と復帰', s.injuries)}${list('一軍と二軍の入れ替え', s.moves)}${list('そのほかの出来事', s.others)}
    </div>
    <div class="lv-ctl"><button id="sk-close" style="width:100%">閉じる</button></div></div>`;
  document.body.append(root);
  document.body.classList.add('lv-open');
  const close = () => { root.remove(); document.body.classList.remove('lv-open'); };
  root.querySelector('#sk-close')!.addEventListener('click', close);
  root.querySelectorAll<HTMLElement>('[data-sk-go]').forEach((b) => b.addEventListener('click', () => {
    close();
    openReinforceTab(b.dataset.skGo as 'trade' | 'market' | 'foreign');
    app.screen = 'reinforce';
    app.refresh();
  }));
}
