// 新人からの評判（指名拒否の起きやすさ）の1行。ドラフトと戦力の整理の画面に出す
import { EARLY_CUT_MEMORY } from '../config/draft';
import { reputation } from '../core/keep';
import type { World } from '../core/season/types';

export function reputationNote(w: World): string {
  const r = reputation(w, w.userTeamId);
  const cls = r.word === '悪い' ? 'lose' : r.word === '良い' ? 'win' : '';
  return `<p class="muted small">新人からの評判：<b class="${cls}">${r.word}</b>${r.cuts ? `（この${EARLY_CUT_MEMORY}年で、早くに手放した新人${r.cuts}人）` : ''}</p>`;
}
