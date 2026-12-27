// BGMの曲と音量（仮置き）。曲はこのゲームのために作ったもので、音はアプリの中で合成する
// 音符の書き方：「高さ:長さ」。長さは16分音符いくつ分か（4拍子の1小節＝16）。「-」は休み。小節は「|」で区切る

export type SongKey = 'home' | 'live';
/** 音色：エレピ、やわらかい和音、ベース、金管、小さな鈴 */
export type Voice = 'epiano' | 'pad' | 'bass' | 'brass' | 'bell';
export interface Part {
  voice: Voice;
  /** 音の大きさ（1が基準）と、左右の位置（−1＝左、1＝右） */
  gain: number;
  pan: number;
  notes: string;
}
export interface Song {
  /** 速さ（1分間の拍数）と小節の数 */
  bpm: number;
  bars: number;
  /** 裏拍の遅れ（0＝まっすぐ） */
  swing: number;
  /** 響きの深さ */
  reverb: number;
  parts: Part[];
  /** 打楽器：小節ごとのパターンの名前。x＝鳴らす、X＝強く（1文字が16分音符） */
  drums: Record<string, Partial<Record<'kick' | 'snare' | 'hat' | 'rim' | 'taiko' | 'clap', string>>>;
  drumPlan: string;
}

/** 和音を、1小節の刻みの形にする */
const comp = (chord: string, shape: string) => shape.replace(/#/g, chord);
const each = (chords: string[], shapes: string[]) => chords.map((c, i) => comp(c, shapes[i % shapes.length])).join(' | ');

// ---------- ふだんの画面：落ち着いた曲（ヘ長調・ゆったり） ----------
const HOME_CHORDS = [
  'A3+C4+E4', 'A3+C4+F4', 'A3+D4+F4', 'G3+Bb3+E4', 'G3+C4+E4', 'A3+C4+F4', 'Bb3+D4+F4', 'Bb3+D4+E4',
  'A3+C4+E4', 'A3+C4+F4', 'A3+D4+F4', 'G3+Bb3+E4', 'G3+C4+E4', 'F#3+C4+D4', 'Bb3+D4+F4', 'Bb3+C4+F4',
  'A3+D4+F4', 'G3+C4+E4', 'G3+C4+E4', 'F3+A3+D4', 'G3+Bb3+D4', 'A3+C4+E4', 'A3+D4+F4', 'Bb3+C4+F4',
  'A3+C4+E4', 'A3+C4+F4', 'A3+D4+F4', 'G3+Bb3+E4', 'G3+C4+E4', 'F#3+C4+D4', 'Bb3+D4+F4', 'A3+C4+E4',
];
const HOME: Song = {
  bpm: 92, bars: 32, swing: 0.12, reverb: 0.24,
  parts: [
    { voice: 'epiano', gain: 0.4, pan: -0.25, notes: each(HOME_CHORDS, ['#:6 -:4 #:4 -:2', '-:2 #:4 -:4 #:6']) },
    { voice: 'pad', gain: 0.16, pan: 0.2, notes: each(HOME_CHORDS, ['#:16']) },
    { voice: 'bass', gain: 0.62, pan: 0, notes: [
      'F2:6 F2:2 C3:4 E2:4', 'D2:6 D2:2 A2:4 A2:4', 'Bb1:6 Bb1:2 F2:4 B1:4', 'C2:6 C2:2 G2:4 G2:4', 'A2:6 A2:2 E2:4 E2:4', 'D2:6 D2:2 A2:4 F2:4', 'G2:6 G2:2 D2:4 D2:4', 'C2:6 C2:2 G2:4 E2:4',
      'F2:6 F2:2 C3:4 E2:4', 'D2:6 D2:2 A2:4 A2:4', 'Bb1:6 Bb1:2 F2:4 B1:4', 'C2:6 C2:2 G2:4 G2:4', 'A2:6 A2:2 E2:4 E2:4', 'D2:6 D2:2 A2:4 F#2:4', 'G2:6 G2:2 D2:4 D2:4', 'C2:6 C2:2 G2:4 C2:4',
      'Bb1:6 Bb1:2 F2:4 F2:4', 'C2:6 C2:2 G2:4 G2:4', 'A2:6 A2:2 E2:4 E2:4', 'D2:6 D2:2 A2:4 A2:4', 'G2:6 G2:2 D2:4 D2:4', 'A2:6 A2:2 E2:4 E2:4', 'Bb1:6 Bb1:2 F2:4 F2:4', 'C2:6 C2:2 G2:4 E2:4',
      'F2:6 F2:2 C3:4 E2:4', 'D2:6 D2:2 A2:4 A2:4', 'Bb1:6 Bb1:2 F2:4 B1:4', 'C2:6 C2:2 G2:4 G2:4', 'A2:6 A2:2 E2:4 E2:4', 'D2:6 D2:2 A2:4 F#2:4', 'G2:6 G2:2 C2:4 C2:4', 'F2:6 F2:2 C2:4 C2:4',
    ].join(' | ') },
    { voice: 'epiano', gain: 0.6, pan: 0.12, notes: [
      // A：短い呼びかけと、長い休み
      '-:4 C5:4 A4:2 C5:2 D5:4', 'C5:10 -:6', '-:4 D5:4 Bb4:2 D5:2 F5:4', 'E5:6 C5:6 -:4', '-:4 E5:4 D5:2 C5:2 A4:4', 'C5:8 A4:4 -:4', '-:2 Bb4:4 A4:2 G4:4 D5:4', 'C5:10 -:6',
      '-:4 C5:4 A4:2 C5:2 D5:4', 'F5:10 -:6', '-:4 D5:4 Bb4:2 D5:2 F5:4', 'G5:6 E5:6 -:4', '-:4 E5:4 D5:2 C5:2 A4:4', 'D5:6 C5:2 A4:4 -:4', '-:2 Bb4:4 D5:2 C5:4 A4:4', 'G4:10 -:6',
      // B：少し上へ
      'F5:6 D5:2 F5:4 A5:4', 'G5:8 E5:4 -:4', 'E5:6 C5:2 E5:4 G5:4', 'F5:8 D5:4 -:4', 'D5:6 Bb4:2 D5:4 F5:4', 'E5:6 D5:2 C5:4 -:4', 'D5:4 F5:4 E5:4 D5:4', 'C5:12 -:4',
      // A：もとに戻って落ち着く
      '-:4 C5:4 A4:2 C5:2 D5:4', 'C5:10 -:6', '-:4 D5:4 Bb4:2 D5:2 F5:4', 'E5:6 C5:6 -:4', '-:4 E5:4 D5:2 C5:2 A4:4', 'D5:6 C5:2 A4:4 -:4', '-:2 G4:4 A4:2 Bb4:4 G4:4', 'F4:12 -:4',
    ].join(' | ') },
    { voice: 'bell', gain: 0.2, pan: 0.45, notes: Array.from({ length: 32 }, (_, i) => (i >= 16 && i < 24 ? '-:16' : i % 4 === 1 ? '-:10 A5:2 C6:4' : i % 4 === 3 ? '-:10 G5:2 C6:4' : '-:16')).join(' | ') },
  ],
  drums: {
    a: { kick: 'x.....x...x.....', rim: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' },
    b: { kick: 'x.....x...x.....', rim: '....x.......x..x', hat: 'x.x.x.x.x.x.xxx.' },
    n: { hat: 'x...x...x...x...' },
  },
  drumPlan: 'n n n n a a a b a a a b a a a b a a a b a a a b a a a b a a n n',
};

// ---------- 試合速報：応援のような力強い曲（ハ長調・速め） ----------
const LIVE_CHORDS = [
  'C4+E4+G4', 'C4+E4+G4', 'C4+F4+A4', 'D4+G4+B4', 'C4+E4+A4', 'C4+F4+A4', 'D4+G4+B4', 'D4+G4+B4',
  'C4+E4+G4', 'C4+E4+G4', 'C4+F4+A4', 'D4+G4+B4', 'C4+E4+A4', 'C4+F4+A4', 'D4+G4+B4', 'C4+E4+G4',
  'C4+E4+A4', 'C4+E4+A4', 'C4+F4+A4', 'C4+F4+A4', 'D4+F4+A4', 'D4+F4+A4', 'D4+G4+B4', 'D4+G4+B4',
  'C4+F4+A4', 'D4+G4+B4', 'B3+E4+G4', 'C4+E4+A4', 'C4+F4+A4', 'D4+G4+B4', 'C4+E4+G4', 'D4+G4+B4',
];
const LIVE_ROOTS = ['C2', 'C2', 'F2', 'G2', 'A2', 'F2', 'G2', 'G2', 'C2', 'C2', 'F2', 'G2', 'A2', 'F2', 'G2', 'C2', 'A2', 'A2', 'F2', 'F2', 'D2', 'D2', 'G2', 'G2', 'F2', 'G2', 'E2', 'A2', 'F2', 'G2', 'C2', 'G2'];
const LIVE: Song = {
  bpm: 144, bars: 32, swing: 0, reverb: 0.16,
  parts: [
    { voice: 'brass', gain: 0.24, pan: -0.35, notes: each(LIVE_CHORDS, ['#:2 -:2 #:2 #:2 -:2 #:2 #:2 -:2']) },
    { voice: 'pad', gain: 0.12, pan: 0.3, notes: each(LIVE_CHORDS, ['#:16']) },
    { voice: 'bass', gain: 0.62, pan: 0, notes: each(LIVE_ROOTS, ['#:2 #:2 #:2 #:2 #:2 #:2 #:2 #:2']) },
    { voice: 'brass', gain: 0.5, pan: 0.1, notes: [
      // A：応援の呼びかけ
      'G4:3 G4:1 C5:4 E5:4 D5:2 C5:2', 'G5:6 E5:6 -:4', 'A5:3 A5:1 G5:4 F5:4 E5:2 F5:2', 'D5:10 -:6', 'E5:3 E5:1 C5:4 A4:4 C5:2 E5:2', 'F5:6 A5:6 -:4', 'G5:3 F5:1 D5:4 B4:4 D5:4', 'G5:8 -:8',
      'G4:3 G4:1 C5:4 E5:4 D5:2 C5:2', 'G5:6 E5:6 -:4', 'A5:3 A5:1 G5:4 F5:4 E5:2 F5:2', 'D5:6 G5:6 -:4', 'E5:3 E5:1 A5:4 G5:4 E5:4', 'F5:4 E5:4 D5:4 C5:4', 'B4:3 C5:1 D5:4 F5:4 D5:4', 'C5:10 -:6',
      // B：低くためて、太鼓が前に出る
      'A4:4 -:4 A4:2 B4:2 C5:4', 'E5:6 C5:2 A4:4 -:4', 'F4:4 -:4 F4:2 G4:2 A4:4', 'C5:6 A4:2 F4:4 -:4', 'D5:4 -:4 D5:2 E5:2 F5:4', 'A5:6 F5:2 D5:4 -:4', 'G5:4 -:4 G4:4 -:4', 'G4:2 A4:2 B4:2 C5:2 D5:2 E5:2 F5:2 G5:2',
      // C：いちばん高く
      'A5:6 F5:2 C5:4 F5:4', 'B5:6 G5:2 D5:4 G5:4', 'G5:6 E5:2 B4:4 E5:4', 'C6:6 A5:2 E5:4 -:4', 'A5:3 A5:1 A5:4 G5:4 F5:4', 'G5:3 G5:1 G5:4 F5:4 D5:4', 'E5:4 G5:4 C6:8', 'B5:4 -:4 G4:2 A4:2 B4:2 D5:2',
    ].join(' | ') },
    { voice: 'brass', gain: 0.22, pan: 0.4, notes: [
      ...Array.from({ length: 16 }, () => '-:16'), ...Array.from({ length: 8 }, () => '-:16'),
      'C5:6 A4:2 F4:4 A4:4', 'D5:6 B4:2 G4:4 B4:4', 'B4:6 G4:2 E4:4 G4:4', 'E5:6 C5:2 A4:4 -:4', 'F5:3 F5:1 F5:4 E5:4 C5:4', 'D5:3 D5:1 D5:4 D5:4 B4:4', 'C5:4 E5:4 G5:8', 'D5:4 -:12',
    ].join(' | ') },
  ],
  drums: {
    a: { kick: 'X...x...X...x...', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', taiko: 'X.......x.x.....' },
    f: { kick: 'X...x...X...x...', snare: '....X...X.x.XxXx', hat: 'x.x.x.x.x.x.....', taiko: 'X.......x.x.x.x.' },
    t: { taiko: 'X..xX...X..xX.x.', clap: '....X.......X...', hat: 'x...x...x...x...' },
    u: { taiko: 'X.x.X.x.XxXxXxXx', snare: 'x.x.x.x.xxxxxxxx' },
  },
  drumPlan: 'a a a f a a a f a a a f a a a f t t t t t t t u a a a f a a a f',
};

export const SONGS: Record<SongKey, Song> = { home: HOME, live: LIVE };

/** 音量の段階。初めは「小」 */
export const BGM_LEVELS = [['off', 'なし', 0], ['low', '小', 0.35], ['mid', '中', 0.65], ['high', '大', 1]] as const;
export type BgmLevel = (typeof BGM_LEVELS)[number][0];
export const BGM_DEFAULT: BgmLevel = 'low';
/** 曲の切り替えにかける秒数と、試合が終わった後の速報の曲の小ささ */
export const BGM_FADE = 0.9;
export const BGM_AFTER_GAME = 0.4;
