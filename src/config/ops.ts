// 作戦の頻度の設定（仮置き。design.md 5.2.1。2026-12-29 決定）

/** 頻度を選べる作戦：バント・盗塁・エンドラン・代打・代走・守備固め・敬遠 */
export type OpKey = 'bunt' | 'steal' | 'hnr' | 'ph' | 'pr' | 'def' | 'ibb';
/** 段階：0＝しない、1＝少なめ、2＝ふつう、3＝多め、4＝積極的 */
export type OpLevel = 0 | 1 | 2 | 3 | 4;
export const OP_LEVELS: readonly { v: OpLevel; name: string }[] = [{ v: 0, name: 'しない' }, { v: 1, name: '少なめ' }, { v: 2, name: 'ふつう' }, { v: 3, name: '多め' }, { v: 4, name: '積極的' }];
export const OP_NORMAL: OpLevel = 2;

export const OPS: readonly { key: OpKey; name: string; note: string }[] = [
  { key: 'bunt', name: '送りバント', note: '走者を進める代わりに、アウトを1つ渡します。1点を取りにいく作戦です' },
  { key: 'steal', name: '盗塁', note: '足の速い選手がいるほど得をします。増やすほど、足の遅い走者も走り、相手にも警戒されます' },
  { key: 'hnr', name: 'エンドラン', note: '併殺が減り、ヒットで三塁へ進みやすくなります。三振すると、走者が刺されやすくなります' },
  { key: 'ph', name: '代打', note: '7回から、同点か負けているときに、打力の落ちる打順へ送ります。控えの打力が高いほど効きます' },
  { key: 'pr', name: '代走', note: '7回から、同点か2点差までで負けているときに、足の遅い走者に代えます。主力が退くこともあります' },
  { key: 'def', name: '守備固め', note: '7回から、3点差以内で勝っているときに、守備のうまい控えに代えます。その後の打力は落ちます' },
  { key: 'ibb', name: '敬遠', note: '7回から、1点を争う場面で強打者を歩かせます。走者は1人増えます' },
];

/** 段階ごとの、ふつうに対する倍率 */
export const OP_RATE: readonly number[] = [0, 0.5, 1, 1.6, 2.4];

/** 盗塁：「多め」から1段ごとに、走る走者の足の下限が下がり、相手に警戒されて成功率が下がる */
export const OP_STEAL = { minSpeedPerLevel: -4, alertPerLevel: -0.025 } as const;
/** バント：「多め」から1段ごとに、送る打者の長打の上限が広がる。打力の低い打者ほど送る（上限との差 ÷ weak。range の間）。割合の上限 */
export const OP_BUNT = { maxPowerPerLevel: 2, weak: 12, range: [0.15, 1.3], max: 0.85 } as const;

/** 代打：この回から。控えの打撃（左右の相性を含む）が gain 以上うわまわれば考える（段階が上がるほど、差が小さくても送る。[しない〜積極的]）。base は割合。cold は、途中から打つ難しさ（巧打・長打から引く） */
export const OP_PH = { inning: 7, behind: 6, gain: [99, 4, 0, -3, -6], base: 0.8, cold: 2, platoon: 3 } as const;
/** 代走：この回から。走者の足がこの値以下で、控えがこれだけ速ければ考える */
export const OP_PR = { inning: 7, behind: 2, maxSpeed: 66, gain: 5, base: 0.8 } as const;
/** 守備固め：この回から、このリードまで。1回に代える人数の上限 */
export const OP_DEF = { inning: 7, lead: 3, gain: 4, full: 10, base: 0.8, max: 2 } as const;
/** 敬遠：この回から、この点差まで。打者と次の打者の打撃の差 */
export const OP_IBB = { inning: 7, close: 1, gain: 2, full: 8, base: 0.7 } as const;
/** エンドラン：打者の巧打・走者の足・点差の条件、割合。三振のときの走者の成功率の低下、ヒットで先の塁へ進む確率の上乗せ、打者の長打の低下 */
export const OP_HNR = { contact: 48, speed: 45, close: 4, base: 0.05, caught: -0.3, advance: 0.35, power: -8 } as const;

/** 途中から出た野手の、疲労と故障の割合（先発で出た選手を1とする） */
export const SUB_LOAD = 0.4;

/**
 * 他球団の決め方：顔ぶれがリーグ平均からこれだけ離れるごとに1段。好みの散らばり。
 * 極端な「しない」「積極的」は選ばない。盗塁は、足の差がそのまま回数に出るので、いつも「ふつう」（段階まで変えると、球団ごとの差が現実より大きくなりすぎる）
 */
export const AI_OPS = { perLevel: 4, noise: 0.45, fixed: ['steal'] as readonly OpKey[], range: [1, 3] } as const;
