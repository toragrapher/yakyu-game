// 優先して使う選手の設定（仮置き。design.md 4.13）

/** 選べる人数（全員を優先にすると、入れ替えが止まってしまうため） */
export const PRIORITY_MAX = 8;
/** 一軍・二軍の入れ替えで、評価に足すポイント（二軍の選手が、これより大きく上回らない限り落とさない） */
export const PRIORITY_KEEP = 12;
/** 自動のスタメン・先発・勝ちパターンで、評価に足すポイント */
export const PRIORITY_PLAY = 8;
