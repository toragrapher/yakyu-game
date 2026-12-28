// 順位が決まった後の若手起用の設定（仮置き。design.md 4.16）

/** 試す若手：この年齢以下で、将来性が今の力をこれだけ上回る選手 */
export const YOUTH_AGE = 24;
export const YOUTH_ROOM = 5;
/** 将来性はこのランク以上、今の力はこの値以上（まだ一軍に出すには早い選手は上げない） */
export const YOUTH_MIN_RANK = 'C';
export const YOUTH_MIN_OVERALL = 40;
/** 若手に席をゆずる選手：この年齢以上 */
export const YOUTH_VETERAN_AGE = 26;
/** 一軍に上げる若手の人数（区分ごと。先発・中継ぎ・野手） */
export const YOUTH_SLOTS = { SP: 2, RP: 2, F: 4 } as const;
/** 若手とタイトルを争う選手を、自動のスタメン・先発で選ぶときに足すポイント */
export const YOUTH_PLAY = 20;

/** タイトル争い：リーグの上位この人数まで、かつ1位との差が下の値以内 */
export const TITLE_RACE_TOP = 3;
export const TITLE_RACE_GAP = { avg: 0.015, hr: 5, rbi: 10, sb: 5, w: 2, era: 0.3, sv: 4, k: 15 } as const;
