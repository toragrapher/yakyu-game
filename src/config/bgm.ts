// BGMの曲と音量（仮置き）。曲はこのゲームのために作ったもので、音はアプリの中で合成する
// 音符の書き方：「高さ:長さ」。長さは16分音符いくつ分か（4拍子の1小節＝16）。「-」は休み。小節は「|」で区切る

/** ふだんの画面、試合速報、ドラフト会議 */
export type SongKey = 'home' | 'live' | 'draft';
/** 音色：刻む弦、のばす弦、やわらかい和音、ベース、金管の合いの手、トランペット、木琴、ハープ、電気ピアノ、鉄琴、やわらかい金管 */
export type Voice = 'spiccato' | 'strings' | 'pad' | 'bass' | 'brass' | 'trumpet' | 'marimba' | 'harp' | 'epiano' | 'vibes' | 'flugel';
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
  drums: Record<string, Partial<Record<'kick' | 'snare' | 'hat' | 'rim' | 'taiko' | 'clap' | 'whistle', string>>>;
  drumPlan: string;
}

/** 和音を、1小節の刻みの形にする */
const comp = (chord: string, shape: string) => shape.replace(/#(?=:)/g, chord);
const each = (chords: string[], shapes: string[]) => chords.map((c, i) => comp(c, shapes[i % shapes.length])).join(' | ');
/** 和音の音を、順番（0＝いちばん低い音）どおりに1つずつ鳴らす */
const arp = (chords: string[], order: number[], len: number) => chords.map((c) => { const t = c.split('+'); return order.map((i) => `${t[i % t.length]}:${len}`).join(' '); }).join(' | ');
const rest = (n: number) => Array.from({ length: n }, () => '-:16');

// ---------- ふだんの画面：夜のニュース番組のスポーツコーナーのような、落ち着いた曲（ハ短調） ----------
// [電気ピアノの和音, ベースの根音, 5度, 1オクターブ上（か、次へつなぐ音）]
type Chord = [string, string, string, string];
const CM9: Chord = ['Eb3+G3+Bb3+D4', 'C2', 'G2', 'C3'];
const FM9: Chord = ['Eb3+G3+Ab3+C4', 'F2', 'C2', 'F2'];
const BB13: Chord = ['D3+G3+Ab3+C4', 'Bb1', 'F2', 'Bb2'];
const EB9: Chord = ['D3+F3+G3+Bb3', 'Eb2', 'Bb2', 'Eb2'];
const AB9: Chord = ['G3+Bb3+C4+Eb4', 'Ab2', 'Eb2', 'Ab2'];
const DM7: Chord = ['F3+Ab3+C4+D4', 'D2', 'Ab2', 'D2'];
const G7: Chord = ['F3+Ab3+B3+Eb4', 'G2', 'D2', 'G2'];
const GM7: Chord = ['F3+Bb3+D4', 'G2', 'D2', 'G2'];
const HOME_CHORDS: Chord[] = [
  CM9, FM9, BB13, EB9, AB9, DM7, G7, CM9,
  AB9, BB13, GM7, CM9, FM9, BB13, EB9, G7,
  CM9, CM9, FM9, FM9, AB9, G7, CM9, G7,
  CM9, FM9, BB13, EB9, AB9, DM7, G7, CM9,
];
const HOME_KEYS = HOME_CHORDS.map((c) => c[0]);
/** 少し後ろに引っかけるベース。最後の音は、次の小節の根音へつなぐ */
const HOME_BASS = HOME_CHORDS.map(([, r, f, o], i) => `${r}:5 -:1 ${r}:2 ${f}:3 -:1 ${o}:2 ${i % 4 === 3 ? '-' : f}:2`).join(' | ');
const HOME: Song = {
  bpm: 98, bars: 32, swing: 0.2, reverb: 0.34,
  parts: [
    { voice: 'epiano', gain: 0.68, pan: -0.2, notes: each(HOME_KEYS, ['#:3 -:3 #:2 -:4 #:3 -:1', '-:2 #:4 -:4 #:2 -:4']) },
    { voice: 'pad', gain: 0.1, pan: 0.2, notes: each(HOME_KEYS, ['#:16']) },
    { voice: 'bass', gain: 0.44, pan: 0, notes: HOME_BASS },
    { voice: 'flugel', gain: 0.54, pan: 0.12, notes: [
      // A：静かに語りかけるような節
      '-:4 G4:2 Bb4:2 C5:6 D5:2', 'Eb5:4 D5:2 C5:2 G4:8', '-:4 G4:2 Ab4:2 Bb4:4 D5:4', 'C5:2 Bb4:10 -:4',
      '-:4 Eb5:2 D5:2 C5:4 Bb4:4', 'Ab4:6 F4:2 Ab4:4 C5:4', 'B4:6 Ab4:2 Eb5:4 D5:4', 'C5:10 -:6',
      // B：鉄琴にゆずる
      ...rest(8),
      // C：原稿を読む間の、間を大事にした所
      ...rest(3), '-:8 C5:2 Eb5:2 G5:4', ...rest(3), '-:8 D5:4 B4:4',
      // A：もう一度。少しだけ高く終わる
      '-:4 G4:2 Bb4:2 C5:6 D5:2', 'Eb5:4 D5:2 C5:2 G4:8', '-:4 G4:2 Ab4:2 Bb4:4 D5:4', 'F5:2 G5:10 -:4',
      '-:4 Eb5:2 D5:2 C5:4 Bb4:4', 'Ab4:6 F4:2 Ab4:4 C5:4', 'B4:6 D5:2 Eb5:4 D5:4', 'C5:10 -:6',
    ].join(' | ') },
    { voice: 'vibes', gain: 0.48, pan: 0.35, notes: [
      ...rest(3), '-:8 D5:2 F5:2 G5:4', ...rest(3), '-:8 G5:2 Bb5:2 D6:4',
      'Eb5:2 -:2 G5:2 Eb5:2 C5:4 Bb4:4', 'D5:2 -:2 F5:2 D5:2 C5:8', 'Bb4:2 -:2 D5:2 F5:2 D5:8', 'Eb5:4 D5:4 C5:4 G4:4',
      'Ab4:2 C5:2 Eb5:2 G5:2 F5:8', 'D5:4 F5:4 G5:4 F5:4', 'G5:6 F5:2 D5:8', 'B4:4 Eb5:4 Ab5:4 G5:4',
      '-:8 G5:2 D5:2 Bb4:4', ...rest(1), '-:8 G5:2 Eb5:2 C5:4', ...rest(1), '-:8 G5:2 Eb5:2 C5:4', ...rest(1), '-:8 G5:2 D5:2 Bb4:4', ...rest(1),
      ...rest(3), '-:8 D5:2 F5:2 Bb5:4', ...rest(3), '-:8 G5:2 Bb5:2 D6:4',
    ].join(' | ') },
    { voice: 'strings', gain: 0.17, pan: -0.25, notes: [
      ...rest(8),
      'G4:16', 'F4:16', 'F4:16', 'G4:16', 'Ab4:16', 'G4:16', 'F4:16', 'F4:8 B4:8',
      ...rest(8),
      'G4:16', 'Ab4:16', 'Ab4:16', 'G4:16', 'G4:16', 'F4:16', 'F4:16', 'Eb4:16',
    ].join(' | ') },
  ],
  drums: {
    a: { kick: 'X.....x...x.....', rim: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' },
    b: { kick: 'X.....x...x.....', rim: '....X.......X..x', hat: 'x.xxx.x.x.xxx.x.' },
    c: { kick: 'X.........x.....', rim: '............X...', hat: 'x...x...x...x...' },
    f: { kick: 'X.....x...x.....', rim: '....X..x..x.X.x.', hat: 'x.x.x.x.x.......' },
  },
  drumPlan: 'a a a b a a a f b b b b b b b f c c c c c c c f a a a b a a a f',
};

// ---------- 試合速報：球場の応援歌のような曲（変ロ長調） ----------
const BB = 'Bb3+D4+F4', EB = 'Bb3+Eb4+G4', F = 'A3+C4+F4', CM = 'C4+Eb4+G4', GM = 'Bb3+D4+G4';
const LIVE_CHORDS = [
  BB, BB, F, F,
  BB, BB, EB, BB, BB, CM, F, BB,
  BB, GM, EB, F,
  EB, BB, CM, F, EB, BB, F, BB,
  BB, GM, EB, BB, BB, CM, F, BB,
];
const LIVE_ROOTS = ['Bb1', 'Bb1', 'F2', 'F2', 'Bb1', 'Bb1', 'Eb2', 'Bb1', 'Bb1', 'C2', 'F2', 'Bb1', 'Bb1', 'G2', 'Eb2', 'F2', 'Eb2', 'Bb1', 'C2', 'F2', 'Eb2', 'Bb1', 'F2', 'Bb1', 'Bb1', 'G2', 'Eb2', 'Bb1', 'Bb1', 'C2', 'F2', 'Bb1'];
/** 覚えやすい、短い節（スタンドの全員で歌う所） */
const CHEER = ['F4:4 Bb4:4 D5:4 Bb4:4', 'C5:4 D5:2 C5:2 Bb4:4 -:4', 'G4:4 Bb4:4 D5:4 Eb5:4', 'F5:8 D5:4 -:4', 'F5:4 F5:2 G5:2 F5:4 D5:4', 'Eb5:4 D5:4 C5:4 -:4', 'D5:4 C5:2 Bb4:2 A4:4 C5:4', 'Bb4:10 -:6'];
const LIVE: Song = {
  bpm: 132, bars: 32, swing: 0, reverb: 0.26,
  parts: [
    { voice: 'trumpet', gain: 0.54, pan: 0.05, notes: [
      // 前ぶれのファンファーレ
      'F4:2 Bb4:2 D5:2 F5:6 D5:2 F5:2', 'Bb5:12 -:4', '-:16', '-:8 F4:2 G4:2 A4:2 C5:2',
      ...CHEER,
      // 掛け合い：ラッパと手拍子
      'Bb4:2 Bb4:2 -:4 Bb4:2 Bb4:2 -:4', 'D5:2 D5:2 D5:2 -:2 G5:4 -:4', 'Eb5:2 Eb5:2 -:4 Eb5:2 Eb5:2 -:4', 'F5:2 F5:2 F5:2 -:2 C5:2 D5:2 Eb5:2 F5:2',
      // いちばん盛り上がる所
      'Bb5:6 A5:2 G5:4 F5:4', 'F5:6 D5:2 Bb4:4 -:4', 'G5:4 G5:2 F5:2 Eb5:4 D5:4', 'F5:10 -:6', 'Bb5:6 A5:2 G5:4 F5:4', 'D5:4 F5:4 Bb5:8', 'A5:4 G5:4 F5:4 C5:4', 'Bb5:8 -:8',
      ...CHEER,
    ].join(' | ') },
    // 2番目のラッパ：3度下で重なる
    { voice: 'trumpet', gain: 0.26, pan: 0.45, notes: [
      '-:6 D5:6 Bb4:2 D5:2', 'D5:12 -:4', ...rest(2), ...rest(8),
      'F4:2 F4:2 -:4 F4:2 F4:2 -:4', 'Bb4:2 Bb4:2 Bb4:2 -:2 D5:4 -:4', 'G4:2 G4:2 -:4 G4:2 G4:2 -:4', 'A4:2 A4:2 A4:2 -:2 A4:2 Bb4:2 C5:2 A4:2',
      'G5:6 F5:2 Eb5:4 D5:4', 'D5:6 Bb4:2 F4:4 -:4', 'Eb5:4 Eb5:2 D5:2 C5:4 Bb4:4', 'C5:10 -:6', 'G5:6 F5:2 Eb5:4 D5:4', 'Bb4:4 D5:4 F5:8', 'F5:4 Eb5:4 C5:4 A4:4', 'D5:8 -:8',
      'D4:4 F4:4 Bb4:4 F4:4', 'G4:4 Bb4:2 G4:2 D4:4 -:4', 'Eb4:4 G4:4 Bb4:4 C5:4', 'D5:8 Bb4:4 -:4', 'D5:4 D5:2 Eb5:2 D5:4 Bb4:4', 'C5:4 Bb4:4 G4:4 -:4', 'F4:4 F4:2 F4:2 F4:4 A4:4', 'F4:10 -:6',
    ].join(' | ') },
    { voice: 'brass', gain: 0.17, pan: -0.4, notes: each(LIVE_CHORDS, ['-:4 #:2 -:2 -:4 #:2 -:2']) },
    { voice: 'bass', gain: 0.5, pan: -0.05, notes: each(LIVE_ROOTS, ['#:4 #:4 #:4 #:4']) },
  ],
  drums: {
    // 太鼓は「ドン・ドン・ドドドン」、手拍子は裏で応える
    i: { taiko: 'X.......X.......', snare: 'x.xxx.xxx.xxx.xx' },
    w: { whistle: 'X...X...X.X.X...', clap: 'X...X...X.X.X...', taiko: 'X...X...X.X.X...' },
    a: { taiko: 'X...X...X.X.X...', kick: 'x.......x.......', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' },
    f: { taiko: 'X...X...X.X.XxXx', kick: 'x.......x.......', clap: '....x.......x...', whistle: '............X.X.' },
    r: { taiko: 'X.X.....X.X.....', clap: '....X.X.....X.X.', whistle: '....x.x.....x.x.' },
    q: { taiko: 'X.X.X...X.......', clap: '........X.X.X...', snare: '............xxxx' },
    c: { taiko: 'X.x.X.x.X.X.X.x.', kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' },
  },
  drumPlan: 'i i w f a a a f a a a f r q r q c c c f c c c f a a a f a a a f',
};

// ---------- ドラフト会議：弦とハープの優雅な曲（ト長調・ゆったり。打楽器なし） ----------
const DRAFT_CHORDS = [
  'G3+B3+D4+G4+B4', 'F#3+A3+D4+F#4+A4', 'E3+B3+E4+G4+B4', 'F#3+B3+D4+F#4+B4', 'E3+G3+C4+E4+G4', 'D3+G3+B3+D4+G4', 'E3+A3+C4+E4+A4', 'F#3+A3+C4+D4+A4',
  'E3+B3+E4+G4+B4', 'F#3+B3+D4+F#4+B4', 'E3+G3+C4+E4+G4', 'D3+G3+B3+D4+G4', 'E3+A3+C4+E4+A4', 'E3+G3+B3+E4+G4', 'E3+G3+C4+E4+G4', 'F#3+A3+C4+D4+A4',
  'G3+B3+D4+G4+B4', 'F#3+B3+D#4+F#4+A4', 'E3+B3+E4+G4+B4', 'E3+G3+C4+E4+G4', 'D3+G3+B3+D4+G4', 'F#3+A3+C4+D4+A4', 'G3+B3+D4+G4+B4', 'G3+B3+D4+G4+B4',
];
const DRAFT_ROOTS = ['G2', 'F#2', 'E2', 'B2', 'C3', 'B2', 'A2', 'D2', 'E2', 'B2', 'C3', 'G2', 'A2', 'E2', 'C3', 'D2', 'G2', 'B2', 'E2', 'C3', 'D2', 'D2', 'G2', 'G2'];
const DRAFT: Song = {
  bpm: 76, bars: 24, swing: 0, reverb: 0.36,
  parts: [
    { voice: 'harp', gain: 0.42, pan: 0.3, notes: arp(DRAFT_CHORDS, [0, 1, 2, 3, 4, 3, 2, 1], 2) },
    { voice: 'strings', gain: 0.4, pan: -0.15, notes: [
      'B4:8 D5:8', 'C#5:4 B4:4 A4:8', 'G4:6 A4:2 B4:8', 'F#5:8 D5:8', 'E5:6 D5:2 C5:4 E5:4', 'D5:12 B4:4', 'C5:6 B4:2 A4:4 C5:4', 'B4:4 A4:12',
      'G5:8 F#5:4 E5:4', 'F#5:8 D5:8', 'E5:6 D5:2 C5:4 G4:4', 'B4:12 -:4', 'C5:4 D5:4 E5:4 A5:4', 'G5:8 E5:8', 'E5:6 F#5:2 G5:4 E5:4', 'D5:12 C5:4',
      'B4:8 D5:8', 'D#5:4 F#5:4 B5:8', 'G5:6 F#5:2 E5:8', 'E5:4 D5:4 C5:4 E5:4', 'D5:8 G5:8', 'F#5:4 E5:4 D5:4 C5:4', 'B4:4 A4:4 G4:8', 'G4:12 -:4',
    ].join(' | ') },
    // 内側の弦：長くのばして支える
    { voice: 'strings', gain: 0.2, pan: 0.2, notes: [
      'G4:16', 'F#4:16', 'E4:16', 'F#4:16', 'G4:16', 'G4:16', 'E4:16', 'F#4:16', 'B4:16', 'B4:16', 'G4:16', 'G4:16', 'A4:16', 'B4:16', 'G4:16', 'A4:16', 'G4:16', 'A4:16', 'B4:16', 'G4:16', 'B4:16', 'A4:16', 'D4:16', 'D4:16',
    ].join(' | ') },
    { voice: 'strings', gain: 0.34, pan: 0.05, notes: each(DRAFT_ROOTS, ['#:16']) },
    { voice: 'pad', gain: 0.1, pan: -0.3, notes: each(DRAFT_CHORDS.map((c) => c.split('+').slice(1, 4).join('+')), ['#:16']) },
  ],
  drums: { n: {} },
  drumPlan: Array.from({ length: 24 }, () => 'n').join(' '),
};

export const SONGS: Record<SongKey, Song> = { home: HOME, live: LIVE, draft: DRAFT };

/** 音量の段階。初めは「小」 */
export const BGM_LEVELS = [['off', 'なし', 0], ['low', '小', 0.35], ['mid', '中', 0.65], ['high', '大', 1]] as const;
export type BgmLevel = (typeof BGM_LEVELS)[number][0];
export const BGM_DEFAULT: BgmLevel = 'low';
/** 曲の切り替えにかける秒数と、試合が終わった後の速報の曲の小ささ */
export const BGM_FADE = 0.9;
export const BGM_AFTER_GAME = 0.4;
