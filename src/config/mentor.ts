// ベテランの指導（仮置き。design.md 4.3）。全球団に同じ決まりで、自動で起きる
export const MENTOR = {
  /** 教える側の年齢（以上）と、教えられる能力の高さ（以上）。教えるのは、得意な能力の上からこの数まで */
  age: 32, ability: 65, keys: 2,
  /** 教わる側の年齢（以下）と、必要な能力の差（以上） */
  young: 24, gap: 5,
  /** 月が替わるたびに、1球団で起きる確率と、身に付く確率、伸びる幅 */
  chance: 0.25, success: 0.7, gain: [1, 2] as [number, number],
} as const;
/** 教えて身に付いた1回ごとに、引退後にコーチの候補になるのに必要な実績が下がる量と、育成力が上がる量（上限） */
export const MENTOR_COACH = { score: 0.04, skill: 3, skillMax: 9 } as const;
