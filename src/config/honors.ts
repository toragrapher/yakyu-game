// 記録の達成・表彰・オールスターの効果の設定（仮置き。design.md 4.15）。伸びる効果は、全球団に同じ決まりで起きる
import type { AbilityKey } from './camp';

/** gain＝伸びる能力の数と幅、chance＝伸びる確率、light・core＝増えるファン、fame＝人気 */
export interface HonorEffect { chance: number; keys: number; gain: [number, number]; light: number; core: number; fame: number; }
export type HonorKind = 'monthly' | 'title' | 'mvp' | 'rookie' | 'milestone' | 'big' | 'feat' | 'club';
export const HONORS: Record<HonorKind, HonorEffect> = {
  /** 月間MVP */
  monthly: { chance: 0.7, keys: 1, gain: [1, 1], light: 1000, core: 100, fame: 0 },
  /** 首位打者・本塁打王・最多勝など */
  title: { chance: 1, keys: 1, gain: [1, 2], light: 2000, core: 300, fame: 3 },
  /** 年間MVP */
  mvp: { chance: 1, keys: 2, gain: [1, 2], light: 5000, core: 800, fame: 6 },
  /** 新人王 */
  rookie: { chance: 1, keys: 2, gain: [1, 2], light: 2500, core: 300, fame: 5 },
  /** 通算の節目（1000安打など）と、大記録（2000安打など） */
  milestone: { chance: 0.5, keys: 1, gain: [1, 1], light: 800, core: 100, fame: 2 },
  big: { chance: 1, keys: 1, gain: [1, 2], light: 4000, core: 600, fame: 6 },
  /** サイクル安打・無安打の試合 */
  feat: { chance: 0.7, keys: 1, gain: [1, 1], light: 2000, core: 200, fame: 4 },
  /** 球団新記録（記録しているのは自球団だけなので、能力は伸びない） */
  club: { chance: 0, keys: 0, gain: [0, 0], light: 500, core: 50, fame: 0 },
};
/** 1人が1年に、表彰と記録で伸びる合計の上限（同じ選手だけが伸び続けないように） */
export const HONOR_YEAR_MAX = 4;
/** この値以上の能力は、表彰では伸びない */
export const HONOR_ABILITY_MAX = 95;
/** タイトルや記録に関係の深い能力（なければ、どれか） */
export const HONOR_KEYS: Record<string, readonly AbilityKey[]> = {
  首位打者: ['contact'], 本塁打王: ['power'], 打点王: ['power', 'contact'], 盗塁王: ['speed'],
  最多勝: ['stamina', 'control'], 最優秀防御率: ['control', 'breaking'], 最多セーブ: ['velocity', 'breaking'], 最多奪三振: ['velocity', 'breaking'],
  h: ['contact'], hr: ['power'], rbi: ['power', 'contact'], sb: ['speed'], k: ['velocity', 'breaking'], w: ['stamina', 'control'], sv: ['velocity', 'breaking'], hld: ['control', 'breaking'],
};

/** オールスター（球団推薦を除く）：他球団の選手との交流で、成長のきっかけをつかむ確率 [この年齢以下, 確率] と、伸びる幅 */
export const EXCHANGE_CHANCE: readonly [number, number][] = [[24, 0.5], [28, 0.35], [32, 0.2], [99, 0.1]];
export const EXCHANGE_GAIN: [number, number] = [1, 2];
/** その年の間、覚醒の前ぶれが出やすくなる倍率 */
export const EXCHANGE_OMEN = 1.5;
/** 交流が続く年数と、数える人数。交渉（FA・自由契約・助っ人）の点数は1人ごと */
export const FRIEND_YEARS = 3;
export const FRIEND_MAX = 3;
export const FRIEND_SCORE = 0.03;
