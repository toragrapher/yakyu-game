// 海外リーグへの挑戦と復帰の設定（仮置き。2026-12-27 決定。design.md 4.11）。金額は万円

// ---------- 行くとき ----------
/** 1年に行く人数（リーグ全体。この範囲で毎年くじ） */
export const ABROAD_COUNT: [number, number] = [0, 4];
/** 行ける選手：総合・年齢・プロ年数 */
export const ABROAD_OVERALL = 80;
export const ABROAD_AGE: [number, number] = [24, 33];
export const ABROAD_PRO_YEARS = 4;
/** 選ばれやすさ：総合がこのポイント上がるごとに約2.7倍。性格ごとの倍率 */
export const ABROAD_SCALE = 5;
export const ABROAD_BY_PERSONALITY: Record<string, number> = { ambitious: 2.5, money: 1.3, local: 0.5, loyal: 0.5, mypace: 0.8 };
/** 譲渡金：総合80で base、scale ポイント上がるごとに約2.7倍。30歳からは割り引く */
export const ABROAD_FEE = { base: 40000, scale: 4.55, max: 250000, oldAge: 30, old: 0.7 } as const;
/** 一軍の日数がこの年数分たまると、譲渡金なしで自分で決められる（海外FA） */
export const ABROAD_FA_YEARS = 9;
/** 海外FAの選手の引き留めがうまくいく確率：基準、愛着1ポイントごと、性格ごと */
export const ABROAD_PERSUADE = { base: 0.3, perAttachment: 0.01, loyal: 0.25, ambitious: -0.15 } as const;
/** 返事による愛着の増減（本人）と、認めたときの、残る選手の愛着・コア層の増え方 */
export const ABROAD_ATTACHMENT = { wait: -6, refuse: -20, failed: -5 } as const;
export const ABROAD_ALLOWED = { mates: 1, core: 0.005 } as const;

// ---------- 海外にいる間 ----------
/** ピーク前の1年の伸び（日本にいるときの年度末と月ごとの分を合わせた額） */
export const ABROAD_GAIN = 3.2;
/** 活躍ぶりの言葉：総合がこの値以上なら */
export const ABROAD_FORM: readonly [number, string][] = [[86, '海外リーグを代表する選手として活躍しています'], [80, '主力として活躍しています'], [74, '出番を分け合いながら戦っています'], [0, '出番が減り、苦しんでいます']];

// ---------- 帰るとき ----------
/** 帰れるようになるまでの年数と、年齢ごとの1年に帰る確率（この年齢以下なら） */
export const RETURN_YEARS = 2;
export const RETURN_CHANCE: readonly [number, number][] = [[30, 0.04], [32, 0.13], [34, 0.3], [36, 0.5], [38, 0.75], [99, 1]];
/** 総合がこの値より低くなると、帰りやすくなる */
export const RETURN_WEAK = { overall: 72, add: 0.25 } as const;
/** 帰るときに、普通の衰えに加えて落ちる分：この年齢を超えた1年ごとの、能力1つの落ち方（平均）とぶれの幅 */
export const RETURN_DROP = { from: 29, perYear: 0.95, spread: [0.6, 1.4] as [number, number] } as const;
/** まれな復活：確率、そのときの落ち方の倍率、衰えにくい年数と、その間の衰えの倍率 */
export const REVIVAL = { chance: 0.13, drop: 0.1, years: 3, decline: 0.15 } as const;
/** 帰る力が残っていなければ、海外で引退する総合 */
export const ABROAD_RETIRE = 62;
/** 希望額のもとになる「昔の実績」：行く前の年俸（力の相場の方が高ければ、相場）に、いなかった年数だけこの割合をかける。上限と下限 */
export const RETURN_FAME = { perYear: 0.92, max: 45000, min: 3000 } as const;
/** 前にいた球団への思い（条件への満足度に足す分）と、戻ったときの愛着 */
export const RETURN_HOME = 0.12;
export const RETURN_ATTACHMENT = 45;
