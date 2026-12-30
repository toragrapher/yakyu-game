// ポストシーズンの設定（提案・仮置き）

/** 名前（実在の大会名は使わない） */
export const POSTSEASON_NAMES = {
  /** リーグ内の短期決戦 */
  league: 'プレーオフ',
  first: 'ファーストステージ',
  second: 'セカンドステージ',
  final: 'ファイナルステージ',
  /** 両リーグの勝者による優勝決定戦 */
  championship: '王座決定シリーズ',
};

/** 1位と戦う前の段階：何勝で勝ち抜けか、最大何試合か */
export const EARLY_STAGE = { winsNeeded: 2, maxGames: 3 };
/** 1位と戦う段階：アドバンテージありのとき（1位に1勝を与える）と、なしのとき */
export const FINAL_STAGE_ADVANTAGE = { winsNeeded: 4, maxGames: 6, advantage: 1 };
export const FINAL_STAGE_PLAIN = { winsNeeded: 4, maxGames: 7, advantage: 0 };
/** 優勝決定シリーズ：4勝で優勝。引き分けがあれば第8戦まで、それでも決まらなければ決まるまで */
export const CHAMPIONSHIP = { winsNeeded: 4, maxGames: 8 };
/** 優勝決定シリーズのホーム：第1・2・6・7戦が上位球団のホーム（2-3-2） */
export const CHAMPIONSHIP_HOME_PATTERN = [0, 0, 1, 1, 1, 0, 0, 0];

/** レギュラーシーズン終了から、ポストシーズン開始までの日数 */
export const DAYS_BEFORE_POSTSEASON = 3;
/** ただし、この日（月-日）より前には始めない */
export const POSTSEASON_FROM = '10-02';
/** シリーズの途中で球場が替わるときに空ける、移動日の日数（MLBと同じ。2-3-2なら第2戦と第5戦の後） */
export const TRAVEL_DAYS = 1;
/** ステージの間の休み */
export const DAYS_BETWEEN_STAGES = 1;

// ---------- 地区制＋ワイルドカード（2026-12-27 決定） ----------
/** 球団数ごとの、地区の数とワイルドカードの数（地区優勝は、地区の数と同じ） */
export const DIVISION_SLOTS: Record<number, { divisions: number; wild: number }> = {
  4: { divisions: 1, wild: 1 }, 5: { divisions: 1, wild: 2 }, 6: { divisions: 2, wild: 1 }, 7: { divisions: 2, wild: 1 }, 8: { divisions: 2, wild: 2 },
  9: { divisions: 3, wild: 1 }, 10: { divisions: 3, wild: 2 }, 11: { divisions: 3, wild: 2 }, 12: { divisions: 3, wild: 3 },
};
/** 地区の名前（地区の数ごと。本拠地が北・東の球団から順に入る） */
export const DIVISION_NAMES: Record<number, readonly string[]> = { 1: ['リーグ'], 2: ['東地区', '西地区'], 3: ['東地区', '中地区', '西地区'] };
/** 同じ地区の相手との試合数を、別の地区の相手の何倍にするか（目安） */
export const DIVISION_GAMES_RATIO = 1.5;
/** 同じ地区の相手と増やす試合（1カードの試合数を選ぶ日程のとき）：地区の球団数ごとの1カードの数と、1球団あたりの合計。どの地区でも合計が同じになる */
export const DIVISION_EXTRA: { pair: Record<number, number>; games: number } = { pair: { 3: 9, 4: 6 }, games: 18 };

/** 段階ごとの決まり。home は、何試合目がどちらのホームか（0＝上位、1＝下位） */
export type RoundKey = 'wc' | 'ds' | 'cs';
export const ROUNDS: Record<RoundKey, { name: string; winsNeeded: number; maxGames: number; home: readonly number[] }> = {
  wc: { name: 'ワイルドカードシリーズ', winsNeeded: 2, maxGames: 3, home: [0, 0, 0] },
  ds: { name: '地区シリーズ', winsNeeded: 3, maxGames: 5, home: [0, 0, 1, 1, 0] },
  cs: { name: '優勝決定シリーズ', winsNeeded: 4, maxGames: 7, home: [0, 0, 1, 1, 1, 0, 0] },
};
/** 組み合わせ（進出の数ごと）。数字は進出の順番（0＝1番目）、'W0' は前の段階の1つ目のシリーズの勝者 */
export type SeedRef = number | `W${number}`;
export const BRACKETS: Record<number, readonly { round: RoundKey; pairs: readonly (readonly [SeedRef, SeedRef])[] }[]> = {
  2: [{ round: 'cs', pairs: [[0, 1]] }],
  3: [{ round: 'wc', pairs: [[1, 2]] }, { round: 'cs', pairs: [[0, 'W0']] }],
  4: [{ round: 'ds', pairs: [[0, 3], [1, 2]] }, { round: 'cs', pairs: [['W0', 'W1']] }],
  5: [{ round: 'wc', pairs: [[3, 4]] }, { round: 'ds', pairs: [[0, 'W0'], [1, 2]] }, { round: 'cs', pairs: [['W0', 'W1']] }],
  6: [{ round: 'wc', pairs: [[3, 4], [2, 5]] }, { round: 'ds', pairs: [[0, 'W0'], [1, 'W1']] }, { round: 'cs', pairs: [['W0', 'W1']] }],
};
