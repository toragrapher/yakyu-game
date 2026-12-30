// 球団施設（仮置き。2026-12-27 に5段階から10段階へ。前の LvN は、今の Lv(2N−1) と同じ効果）。Lv1〜10。上げると効果が上がり、毎年の運用費も増える
import { MARK_EVADE_BY_LEVEL, MARK_POWER_BY_LEVEL } from './mark';

export type FacilityKey = 'batting' | 'pitching' | 'farm' | 'stretch' | 'medical' | 'scout' | 'data' | 'stadium';

export const FACILITY_MAX = 10;

export interface FacilityDef {
  key: FacilityKey;
  name: string;
  /** 何に効くか */
  note: string;
  /** レベルごとの効果の説明（Lv1〜10） */
  effect: readonly string[];
}

/** 次のレベルに上げる工事費（万円）：Lv1→2 から Lv9→10 まで */
export const UPGRADE_COST: readonly number[] = [5000, 7000, 10000, 13000, 18000, 23000, 30000, 38000, 50000];
/** 1年の運用費（万円）：Lv1〜10 */
export const RUNNING_COST: readonly number[] = [3000, 4500, 6000, 8000, 10000, 13000, 16000, 20000, 24000, 29000];

/** 成長の倍率（打撃練習場・投手練習場、二軍球場・寮）：Lv1〜10 */
export const GROWTH_BY_LEVEL: readonly number[] = [1, 1.03, 1.06, 1.09, 1.12, 1.15, 1.18, 1.215, 1.25, 1.28];
export const YOUNG_GROWTH_BY_LEVEL: readonly number[] = [1, 1.025, 1.05, 1.075, 1.1, 1.125, 1.15, 1.175, 1.2, 1.22];
/** 二軍球場・寮が効く年齢（この年齢以下） */
export const YOUNG_AGE = 23;
/** 疲労の回復の倍率（ストレッチルーム） */
export const RECOVERY_BY_LEVEL: readonly number[] = [1, 1.025, 1.05, 1.075, 1.1, 1.125, 1.15, 1.175, 1.2, 1.22];
/** 故障の起きやすさの倍率（ストレッチルーム）と、離脱の日数の倍率（医療室） */
export const INJURY_BY_LEVEL: readonly number[] = [1, 0.965, 0.93, 0.895, 0.86, 0.825, 0.79, 0.755, 0.72, 0.69];
export const HEAL_BY_LEVEL: readonly number[] = [1, 0.965, 0.93, 0.895, 0.86, 0.825, 0.79, 0.755, 0.72, 0.69];
/** スカウトの能力の幅の倍率（スカウトルーム）と、1か月の視察回数の上乗せ */
export const SCOUT_WIDTH_BY_LEVEL: readonly number[] = [1, 0.965, 0.93, 0.895, 0.86, 0.825, 0.79, 0.755, 0.72, 0.69];
export const SCOUT_VISITS_BY_LEVEL: readonly number[] = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2];
/** 助っ人・トレード相手の能力の幅の倍率（データ分析室） */
export const DATA_WIDTH_BY_LEVEL: readonly number[] = [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58, 0.52, 0.47];
/** グッズ・飲食の売上の倍率と、勝ったときにライト層が増える倍率（球場設備） */
export const GOODS_BY_LEVEL: readonly number[] = [1, 1.03, 1.06, 1.095, 1.13, 1.165, 1.2, 1.24, 1.28, 1.31];
export const LIGHT_BY_LEVEL: readonly number[] = [1, 1.025, 1.05, 1.075, 1.1, 1.125, 1.15, 1.175, 1.2, 1.22];

/** 割合を、0.1%きざみの文字にする */
const p1 = (x: number) => `${Math.round(Math.abs(x - 1) * 1000) / 10}%`;
const pct = (xs: readonly number[]) => xs.map((x) => `${x >= 1 ? '+' : '−'}${p1(x)}`);

export const FACILITIES: readonly FacilityDef[] = [
  { key: 'batting', name: '打撃練習場', note: '野手の成長', effect: pct(GROWTH_BY_LEVEL).map((x) => `野手の伸び ${x}`) },
  { key: 'pitching', name: '投手練習場', note: '投手の成長', effect: pct(GROWTH_BY_LEVEL).map((x) => `投手の伸び ${x}`) },
  { key: 'farm', name: '二軍球場・寮', note: `${YOUNG_AGE}歳以下の成長`, effect: pct(YOUNG_GROWTH_BY_LEVEL).map((x) => `${YOUNG_AGE}歳以下の伸び ${x}`) },
  { key: 'stretch', name: 'ストレッチルーム', note: '疲労の回復、故障の予防', effect: pct(RECOVERY_BY_LEVEL).map((x, i) => `疲労の回復 ${x}・故障 −${p1(INJURY_BY_LEVEL[i])}`) },
  { key: 'medical', name: '医療室', note: '故障からの復帰', effect: HEAL_BY_LEVEL.map((x) => `離脱の日数 −${p1(x)}`) },
  { key: 'scout', name: 'スカウトルーム', note: 'ドラフト候補の見極め', effect: SCOUT_WIDTH_BY_LEVEL.map((x, i) => `能力の幅 −${p1(x)}・視察 月+${SCOUT_VISITS_BY_LEVEL[i]}回`) },
  { key: 'data', name: 'データ分析室', note: '助っ人・他球団の選手の見極め、上位球団へのマーク', effect: DATA_WIDTH_BY_LEVEL.map((x, i) => `能力の幅 −${p1(x)}・上位球団へのマーク ${Math.round(MARK_POWER_BY_LEVEL[i] * 100)}%${MARK_EVADE_BY_LEVEL[i] ? `・マークをかわす ${Math.round(MARK_EVADE_BY_LEVEL[i] * 100)}%` : ''}`) },
  { key: 'stadium', name: '球場設備（売店・案内）', note: 'グッズ・飲食の売上、ファンの増え方', effect: GOODS_BY_LEVEL.map((x, i) => `売上 +${p1(x)}・勝利時のファン増 +${p1(LIGHT_BY_LEVEL[i])}`) },
];
