// 新人からの評判（指名拒否の起きやすさ）の1行。ドラフトと戦力の整理の画面に出す
import { EARLY_CUT_MEMORY, EARLY_CUT_YEARS } from '../config/draft';
import { reputation } from '../core/keep';
import type { World } from '../core/season/types';

export function reputationNote(w: World): string {
  const r = reputation(w, w.userTeamId);
  const cls = r.word === '悪い' ? 'lose' : r.word === '良い' ? 'win' : '';
  return `<p class="muted small">新人からの評判：<b class="${cls}">${r.word}</b>${r.cuts ? `（この${EARLY_CUT_MEMORY}年で、早くに手放した新人${r.cuts}人）` : ''}。ドラフトで獲った選手を${EARLY_CUT_YEARS}年以内に自由契約や育成落ちにするほど、次のドラフトで入団を拒否されやすくなります。</p>`;
}
