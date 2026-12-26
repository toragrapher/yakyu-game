// 助っ人外国人の設定（仮置き。2026-12-26 決定）
import type { MainPos, PitcherRole } from '../core/types';

/** 出身国の出やすさと、名前の種類（en＝英語圏、es＝スペイン語圏） */
export const COUNTRIES: readonly { name: string; weight: number; lang: 'en' | 'es' }[] = [
  { name: 'アメリカ', weight: 50, lang: 'en' }, { name: 'ドミニカ共和国', weight: 18, lang: 'es' }, { name: 'ベネズエラ', weight: 12, lang: 'es' },
  { name: 'キューバ', weight: 8, lang: 'es' }, { name: 'カナダ', weight: 4, lang: 'en' }, { name: 'メキシコ', weight: 4, lang: 'es' }, { name: 'オーストラリア', weight: 4, lang: 'en' },
];

const words = (s: string) => s.trim().split(/\s+/);
/** 名前の辞書（架空の組み合わせを作るためのもの） */
export const FOREIGN_NAMES: Record<'en' | 'es', { given: readonly string[]; family: readonly string[] }> = {
  en: {
    given: words('アーロ イーサン ウェイド エリス オリン カーク キーナン グラント コルビー サイラス ジャスパー ジュード セドリック ソーヤー タナー ダリル チェイス テレンス デクスター トレント ネイサン ノーラン パーカー バリー ヒューゴ フィン ブロック ヘクター ホリス マーロン ミッチ メイソン ライル リード ルーファス レナード ロイド ワイアット'),
    family: words('アシュビー アルドリッジ ウィンスロー ウェストン エドワーズ オークリー カーライル ギャラガー キンボール クレイボーン グリフィス コールドウェル サザーランド シェルドン スタンフィールド ソーンダイク ダンフォース チャドウィック ディアボーン トンプキンス ナイチンゲール ニューカム ハサウェイ バーリントン ビショップ フェアバンクス ブラッドショー プレスコット ヘイスティングス ホリングスワース マクファーレン ミドルトン モーランド ラングフォード リッチモンド レディング ロックウッド ワインバーグ'),
  },
  es: {
    given: words('アドリアン イグナシオ エステバン エミリオ オスバルド ガスパル クリストバル グスタボ サルバドール シモン セレスティノ ダビド ディエゴ テオドロ ニコラス ネストル バルタサル ファビアン フェルミン ベニート マティアス マルセロ モイセス ラファエル リサンドロ レアンドロ ロレンソ'),
    family: words('アギラール アルバラード イバラ ウルビーナ エスキベル エチェベリア オルテガ カスタニェダ カルデロン キンテーロ グアルディア サルディバル サンブラーノ セプルベダ ソロルサノ タマヨ デルガディージョ ナバレテ パレデス ビジャロボス フエンテス ブスタマンテ ベナビデス マルドナド モンテーロ モンタルボ ラスカーノ リバデネイラ レデスマ ロサーレス'),
  },
};

/** 年齢 */
export const FOREIGN_AGE: [number, number] = [25, 34];
/** 能力上限の補正（日本の選手の平均より高い）と散らばり */
export const FOREIGN_CAP_SHIFT = 6.5;
export const FOREIGN_CAP_SD = 5;

/** ポジションの出やすさ */
export const FOREIGN_POSITIONS: readonly [{ pos: MainPos; role?: PitcherRole }, number][] = [
  [{ pos: 'P', role: 'SP' }, 26], [{ pos: 'P', role: 'RP' }, 18], [{ pos: 'P', role: 'CL' }, 6], [{ pos: '1B' }, 16], [{ pos: '3B' }, 9], [{ pos: '2B' }, 4], [{ pos: 'SS' }, 3], [{ pos: 'OF' }, 18],
];

/** 毎年の候補の人数 */
export const FOREIGN_POOL = 40;
/** 年俸：日本の選手の相場の倍率、下限と上限（万円）。評価のぶれ（総合のポイント。実力とのずれ） */
export const FOREIGN_SALARY_RATE = 1.6;
export const FOREIGN_MIN_SALARY = 5000;
export const FOREIGN_MAX_SALARY = 120000;
export const FOREIGN_EVAL_NOISE = 5;
/** 契約金：年俸に対する割合（その場で払う） */
export const FOREIGN_BONUS_RATE = 0.2;
/** 能力の幅：ドラフト候補の幅に対する倍率（映像や成績があるので狭い） */
export const FOREIGN_WIDTH = 0.7;
/** シーズン中に獲得できる最後の日（月-日。トレードも同じ） */
export const SIGNING_DEADLINE = '07-31';
/** AI球団：助っ人の目標の人数、手放す総合の目安、シーズン中に月ごとに補う確率 */
export const AI_FOREIGN_TARGET = 4;
export const AI_FOREIGN_KEEP = 62;
export const AI_FOREIGN_MIDSEASON = 0.25;
/** 他球団の見る目のぶれ（総合のポイント）。自球団が報告の幅の真ん中で選ぶときの誤差と、同じくらいにする */
export const AI_FOREIGN_NOISE = 4;
/** 他球団の選び方：弱いポジションの上乗せ、年俸（万円）を1ポイントに換算する額、力に対して高すぎると見る倍率 */
export const AI_FOREIGN_NEED = 16;
export const AI_FOREIGN_PRICE = 10000;
export const AI_FOREIGN_OVERPAID = 1.6;
/** 他球団が、自球団の「戦力の整理」より先に助っ人を獲る確率（空いている1枠ごと。残りは自球団の後） */
export const AI_FOREIGN_EARLY = 0.5;
