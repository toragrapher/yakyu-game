// ストーブリーグの日程（仮置き。2026-12-26 決定）。月-日。1月と2月は翌年
export type OffPhase = 'contracts' | 'fa' | 'active' | 'roster' | 'camp';

/** 段階ごとの始まりと終わり。現実の時期に近づけたもの（FAは日本シリーズの後、土日祝を除く7日間の表明を経て始まる） */
export const OFF_CALENDAR: Record<OffPhase, { from: string; to: string }> = {
  contracts: { from: '11-05', to: '11-14' },
  fa: { from: '11-15', to: '12-05' },
  active: { from: '12-09', to: '12-09' },
  roster: { from: '12-10', to: '01-31' },
  camp: { from: '02-01', to: '02-28' },
};
/** オフの、助っ人の交渉とトレードの最後の日。シーズン中の期限は foreign.ts の SIGNING_DEADLINE（7月31日） */
export const OFF_MARKET_END = '01-31';
/** 期限の何日前から、画面で知らせるか */
export const DEADLINE_NOTICE = 14;
