// 球団設立と初期メンバーの集め方（仮置き）

/** エクスパンションドラフト：既存球団がプロテクトする人数（支配下） */
export const EXPANSION_PROTECT = 33;
/** 初期メンバーの人数（どの方式でも、最初のドラフト前はちょうどこの人数・育成0人で始める） */
export const INITIAL_MEMBERS = 30;
/** 1球団から指名できる人数の上限（球団数が少ないときは自動で増やす） */
export const EXPANSION_MAX_PER_TEAM = 3;

/** トライアウト：自由契約の選手の候補数と、特別ドラフトの新人の候補数 */
export const TRYOUT_POOL = 120;
export const ROOKIE_POOL = 60;
/** トライアウト＋新人で獲れる、特別ドラフトの新人の上限（合計は INITIAL_MEMBERS 人） */
export const ROOKIE_MAX = 28;
/** 特別ドラフトの新人は他球団と取り合う：自球団が1人獲るたびに他球団が指名する人数、1球団が獲る人数、見る目のぶれ */
export const ROOKIE_RIVALS_PER_PICK = 3;
export const ROOKIE_RIVAL_MAX = 3;
export const ROOKIE_RIVAL_NOISE = 4;
/** 自由契約の選手：年齢と、能力上限の補正 */
export const TRYOUT_AGE: [number, number] = [26, 37];
export const TRYOUT_CAP_SHIFT = -14;
/** 合同トライアウトの選手の希望年俸：相場からのずれの幅（年俸から本当の力がわからないようにする） */
export const TRYOUT_SALARY_BLUR: [number, number] = [0.65, 1.35];
/** 合同トライアウトに用意する選手の、今の総合の上限（ほかの球団を出た選手は、これを超えることもある） */
export const TRYOUT_MAX_OVERALL = 60;
/** 特別ドラフトの新人：年齢と、能力上限の補正（将来性は高め、今はまだ低い） */
export const ROOKIE_AGE: [number, number] = [18, 24];
export const ROOKIE_CAP_SHIFT = 3;

/** エクスパンションで選手を取られたAI球団が、人数を埋める若手の能力上限の補正 */
export const FILLER_CAP_SHIFT = -1;

/** 初年度のストーブリーグの合同トライアウト：自由契約の候補の数（年齢・能力はトライアウトと同じ作り方） */
export const JOINT_TRYOUT_POOL = 120;

/** 毎年のストーブリーグの合同トライアウト：候補の数（ほかの球団を自由契約になった選手を入れ、足りない分を作る） */
export const YEARLY_TRYOUT_POOL = 60;

/** 合同トライアウトの候補に、最低でもいるようにする捕手の人数（少ないポジションなので、運が悪いと開幕の人数をそろえられなくなるため） */
export const TRYOUT_MIN_CATCHERS = 6;

/** ポジションごとに、1球団の基本人数より何人まで多く獲れるか */
export const SLOT_SLACK = 3;

/** おまかせ：主力の力を、ほかの球団の平均よりどれだけ下にするか（総合のポイント。すぐに優勝できないように） */
export const OMAKASE_GAP = 5;

/** 新球団の略称の最大文字数 */
export const SHORT_NAME_MAX = 4;
/** 球団名・球場名・ロゴの文字の最大文字数 */
export const TEAM_NAME_MAX = 16;
export const STADIUM_NAME_MAX = 16;
export const LOGO_TEXT_MAX = 3;
