// 上位球団へのマークの設定（仮置き。2026-12-30 決定。design.md 5.2.1）。どの球団にも同じ計算をする

export const MARK = {
  /** マークが100%のとき、打者（巧打・長打）と投手（球速・制球・変化球）の力から、その試合だけ引くポイント */
  points: 5,
  /** 順位ごとの、マークされる強さ（1位から） */
  rank: [1, 0.6, 0.35] as readonly number[],
  /** シーズンの最後に、今年の順位が占める割合（開幕では0で、日がたつほど増える。残りは前年の順位） */
  nowShare: 0.6,
  /** 連覇（2年続けて1位）から、1年ごとに増える分と、その上限 */
  perStreak: 0.25, streakMax: 0.5,
} as const;
/** データ分析室（Lv1〜10）：上位球団をマークする力。Lv5で最大になり、その先は変わらない */
export const MARK_POWER_BY_LEVEL: readonly number[] = [0.4, 0.55, 0.7, 0.85, 1, 1, 1, 1, 1, 1];
/** データ分析室（Lv1〜10）：マークされたときに、かいくぐる割合。Lv6から */
export const MARK_EVADE_BY_LEVEL: readonly number[] = [0, 0, 0, 0, 0, 0.12, 0.24, 0.36, 0.48, 0.6];
/** 画面に出す強さの言葉：マークされる強さがこの値から */
export const MARK_WORDS: readonly (readonly [number, string])[] = [[1.2, 'とても強い'], [0.75, '強い'], [0.35, 'やや強い'], [0.05, '弱い']];
/** 勝因・敗因に書くのは、力が落ちた分がこのポイントから */
export const MARK_NOTE_AT = 2;
