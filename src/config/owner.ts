// オーナーの目標、開幕前の順位予想、月間MVP、止まる出来事の設定（仮置き。design.md 7.0.11・5.5）

/** 達成したときに翌年の予算に足す額（万円）：順位の目標、そのほかの目標、全部達成したときの上乗せ */
export const GOAL_BONUS = { rank: 10000, other: 5000, all: 5000 } as const;
/** 他球団が、来年の年俸を決めるときに当てにする追加予算（万円。平均で受け取る額） */
export const GOAL_BONUS_EXPECTED = 12000;

/** オーナーの信頼（0〜100）：始まりの値、達成・未達成での増減（順位／そのほか） */
export const TRUST_START = 50;
export const TRUST_CHANGE = { rank: [9, -11], other: [5, -6] } as const;
/** 年度を締めるたびに、「ふつう」（始まりの値）へ戻る割合 */
export const TRUST_RECOVER = 0.15;
/** 信頼が高い・低いときの、予算の上乗せの倍率 */
export const TRUST_HIGH = 70;
export const TRUST_LOW = 30;
export const TRUST_FACTOR = { high: 1.25, normal: 1, low: 0.75 } as const;

/** 収支の目標：開幕のときの見込み（控えめに見た収入 − 年俸と費用）に足す額（万円） */
export const PROFIT_EXTRA = 20000;
/** ファンの目標：開幕の人数からの増え方（ビジターも含むコア＋ライト。勝つほど増える）。予想順位の上位・中位・下位 */
export const FAN_GROWTH = { top: 1.04, middle: 1.005, bottom: 0.985 } as const;
/** 育成の目標：この年齢以下で、一軍でこれだけ出た選手の人数 */
export const YOUTH_AGE = 25;
export const YOUTH_PLAY = { pa: 200, ipStarter: 60, gamesReliever: 25 } as const;
export const YOUTH_RANGE: [number, number] = [2, 7];
/** 一軍の若手の人数に対する、目標の割合と上乗せ */
export const YOUTH_SHARE = 0.65;
export const YOUTH_PLUS = 1;

/** 順位予想：解説者の人数、力の見立てのぶれ（総合ポイント）、前の年の勝率の重み、野手・先発・救援の重み */
export const PUNDITS = 3;
export const PUNDIT_NOISE = 1.0;
export const PUNDIT_LAST = 10;
export const PUNDIT_WEIGHTS = { bat: 0.5, sp: 0.32, rp: 0.18 } as const;
/** 開幕から何日間、メインに予想を出すか */
export const PREDICT_DAYS = 14;

/** 月間MVP：対象になる打席・投球回、受賞した選手の愛着 */
export const MONTHLY_MIN = { pa: 50, ip: 8 } as const;
export const MONTHLY_ATTACHMENT = 3;
/** 受賞を、メインに出しておく日数 */
export const MONTHLY_DAYS = 7;

/** 飛ばす途中で止まる出来事 */
export type StopKey = 'offer' | 'reply' | 'request' | 'allstar' | 'injury' | 'feat' | 'awake' | 'omen' | 'mvp' | 'slump';
export const STOPS: readonly { key: StopKey; label: string; note: string; on: boolean }[] = [
  { key: 'offer', label: 'トレードの打診', note: '月が替わると取り下げられます', on: true },
  { key: 'reply', label: '交渉の回答', note: '助っ人・FA・自由契約', on: true },
  { key: 'request', label: '選手からの相談と引退の表明', note: '2週間返事をしないと愛着が下がります', on: true },
  { key: 'allstar', label: 'オールスター', note: '出場選手の発表と、試合の後', on: true },
  { key: 'injury', label: '自球団の故障', note: '長く休むけがだけ', on: false },
  { key: 'feat', label: '記録の達成', note: '自球団の選手とチーム', on: false },
  { key: 'awake', label: '覚醒と移籍の結果', note: '能力が大きく変わったとき', on: false },
  { key: 'omen', label: 'コーチの声', note: '覚醒の前ぶれが出たとき', on: false },
  { key: 'mvp', label: '月間MVPの受賞', note: '自球団の選手が選ばれたとき', on: false },
  { key: 'slump', label: '大型連敗', note: '6連敗したとき', on: false },
];
/** 止まるけがの日数と、連敗の数 */
export const STOP_INJURY_DAYS = 30;
export const STOP_LOSING = 6;

/** オーナーの緊急支援：使える資金がこれより少ないときに頼める（万円）。1年に1回 */
export const SUPPORT_AT = 10000;
/** 支援の額（万円）：基本額＋信頼1ポイントごと（信頼0で3億円、50で7億円、100で11億円） */
export const SUPPORT_BASE = 30000;
export const SUPPORT_PER_TRUST = 800;
/** 支援を受けたときに下がる信頼 */
export const SUPPORT_TRUST_LOSS = 35;

/** オーナーへの利益還元：締めた年の利益がこれ以上のときだけできる（万円）。満額は、利益のこの割合 */
export const RETURN_PROFIT_MIN = 30000;
export const RETURN_SHARE = 0.3;
/** 満額のときに上がる信頼（1億円ごと）と、1年の上限 */
export const RETURN_TRUST = 4;
export const RETURN_TRUST_MAX = 20;
/** 満額より少ないときは、額に応じた分の、さらにこの割合しか上がらない */
export const RETURN_PART = 0.35;
/** 選べる額（満額に対する割合） */
export const RETURN_STEPS: readonly number[] = [1, 0.75, 0.5, 0.25];
/** 他球団は、還元した後にこれだけ使える資金が残るときに、満額を還元する（万円） */
export const RETURN_AI_KEEP = 60000;
