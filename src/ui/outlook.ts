// 3年後の戦力図の表示（分析の画面）。見込みはランクだけで出し、数字は出さない（将来性がわかってしまうため）
import { OUTLOOK_YEARS } from '../config/outlook';
import { fullName } from '../core/labels';
import { rosterOutlook, WORRY_TEXT, type OutlookRow } from '../core/outlook';
import type { World } from '../core/season/types';
import { esc, rankBadge } from './common';

const HEAD = ['今', '来年', '3年後'];
const MARK = { old: ['齢', '35歳以上'], fa: ['FA', 'FA権を取る見込み'], new: ['新', '今は主力でない選手'] } as const;

export function outlookCard(w: World): string {
  const slots = rosterOutlook(w);
  const worry = slots.filter((s) => s.worry);
  const row = (r: OutlookRow, n: number) => `<div class="ol-p" data-player="${r.p.id}">${rankBadge(r.value)}<span class="ol-n"><b>${esc(r.p.foreign ? r.p.familyName : fullName(r.p))}</b><small>${r.p.age + n}歳${r.marks.map((m) => `<i class="ol-${m}" title="${MARK[m][1]}">${MARK[m][0]}</i>`).join('')}</small></span></div>`;
  return `<div class="card">
    <p class="small">今いる選手だけで戦い続けたときの、主力の見込みです。年齢と成長の型から計算したもので、起用やけが、覚醒で変わります。</p>
    ${worry.length ? `<div class="ol-worry">${worry.map((s) => `<div><b>${s.label}</b>　3年後に${WORRY_TEXT[s.worry!]}</div>`).join('')}</div>` : '<p class="small up">3年後まで、大きな穴はなさそうです。</p>'}
    <div class="ol-head"><span></span>${HEAD.map((h) => `<b>${h}</b>`).join('')}</div>
    ${slots.map((s) => `<div class="ol-slot ${s.worry ? 'ol-bad' : ''}"><div class="ol-label">${s.label}</div>${s.years.map((rows, i) => `<div class="ol-col">${rows.map((r) => row(r, OUTLOOK_YEARS[i])).join('')}${rows.length < s.count ? `<div class="ol-none">あと${s.count - rows.length}人</div>` : ''}</div>`).join('')}</div>`).join('')}
    <p class="muted small">印：<i class="ol-new">新</i>今は主力でない選手　<i class="ol-old">齢</i>35歳以上　<i class="ol-fa">FA</i>FA権を取る見込み。助っ人は「今」だけに入れています。名前を長押しすると、選手のページが開きます。</p></div>`;
}
