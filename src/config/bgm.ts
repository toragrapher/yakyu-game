// BGMの曲と音量（仮置き）。曲はこのゲームのために作ったもので、音はアプリの中で合成する
// 音符の書き方：「高さ:長さ」。長さは16分音符いくつ分か（4拍子の1小節＝16）。「-」は休み。小節は「|」で区切る

/** ふだんの画面、試合速報、ドラフト会議 */
export type SongKey = 'home' | 'live' | 'draft';
/** 音色：のばす弦、独奏のバイオリン、低い弦、やわらかい和音、ベース、金管の合いの手、トランペット、チェンバロ、フルート、電気ピアノ、鉄琴、ギターの刻み */
export type Voice = 'strings' | 'violin' | 'cello' | 'pad' | 'bass' | 'brass' | 'trumpet' | 'harpsi' | 'flute' | 'epiano' | 'vibes' | 'guitar';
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
  /** 打楽器：小節ごとのパターンの名前。x＝鳴らす、X＝強く、o＝ごく弱く（1文字が16分音符） */
  drums: Record<string, Partial<Record<'kick' | 'snare' | 'hat' | 'open' | 'shaker' | 'rim' | 'taiko' | 'clap' | 'whistle' | 'cymbal', string>>>;
  drumPlan: string;
}

/** 和音を、1小節の刻みの形にする */
const comp = (chord: string, shape: string) => shape.replace(/#(?=:)/g, chord);
const each = (chords: string[], shapes: string[]) => chords.map((c, i) => comp(c, shapes[i % shapes.length])).join(' | ');
const rest = (n: number) => Array.from({ length: n }, () => '-:16');

/** 音の名前を、半音 n 個分だけ上げ下げする（ベースの経過音を作る） */
const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const shift = (name: string, n: number): string => { const v = KEYS.indexOf(name.slice(0, -1)) + Number(name.slice(-1)) * 12 + n; return `${KEYS[v % 12]}${Math.floor(v / 12)}`; };

// ---------- ふだんの画面：都会の夜を車で流すような、軽やかで洗練された曲（ヘ長調。電気ピアノ・ギターの刻み・跳ねるベース） ----------
// [電気ピアノの和音, ギターの和音（上のほうの3音）, ベースの根音, 5度]
type Chord = [string, string, string, string];
const BBM9: Chord = ['A3+C4+D4+F4', 'D4+F4+A4', 'Bb1', 'F2'];
const A7: Chord = ['G3+B3+Db4+E4', 'Db4+E4+G4', 'A1', 'E2'];
const DM9: Chord = ['F3+A3+C4+E4', 'C4+E4+A4', 'D2', 'A2'];
const CM9: Chord = ['Eb3+G3+Bb3+D4', 'Bb3+D4+G4', 'C2', 'G2'];
const F13: Chord = ['Eb3+G3+A3+D4', 'A3+Eb4+G4', 'F2', 'C2'];
const G13: Chord = ['F3+A3+B3+E4', 'B3+F4+A4', 'G2', 'D2'];
const GM9: Chord = ['F3+G3+Bb3+D4', 'Bb3+D4+F4', 'G2', 'D2'];
const C13: Chord = ['E3+G3+Bb3+D4', 'Bb3+E4+A4', 'C2', 'G2'];
const FM9: Chord = ['E3+G3+A3+C4', 'C4+E4+G4', 'F2', 'C2'];
const AM7: Chord = ['E3+G3+A3+C4', 'C4+E4+G4', 'A1', 'E2'];
const D7: Chord = ['Gb3+A3+C4+Eb4', 'C4+Eb4+Gb4', 'D2', 'A2'];
/** 小節ごとの和音。2つあれば、小節の半分で変わる */
const HOME_A: Chord[][] = [[BBM9], [A7], [DM9], [CM9, F13], [BBM9], [A7], [DM9, G13], [GM9, C13]];
const HOME_CHORDS: Chord[][] = [
  ...HOME_A,
  ...HOME_A.slice(0, 7), [AM7, D7],
  [GM9], [C13], [FM9], [FM9, D7], [GM9], [C13], [AM7, D7], [GM9, C13],
  [BBM9], [BBM9], [AM7], [AM7], [GM9], [GM9], [C13], [C13],
  ...HOME_A,
];
/** 和音を刻む形：1つの和音の小節と、半分で変わる小節 */
const cut = (i: 0 | 1, one: string[], two: string) => HOME_CHORDS.map((c, n) => (c.length === 1 ? comp(c[0][i], one[n % one.length]) : comp(c[1][i], comp(c[0][i], two.replace(/@/g, '#')).replace(/%/g, '#')))).join(' | ');
/** 跳ねるベース：1オクターブ上をはさみ、最後の音で次の根音へ半音でつなぐ */
const HOME_BASS = HOME_CHORDS.map((c, n) => {
  const next = HOME_CHORDS[(n + 1) % HOME_CHORDS.length][0][2];
  const [r, f] = [c[0][2], c[0][3]];
  const lead = shift(next, next === r ? 7 : -1);
  if (c.length === 1) return `${r}:3 -:1 ${shift(r, 12)}:1 -:1 ${r}:2 -:2 ${f}:2 ${r}:1 -:1 ${lead}:2`;
  return `${r}:3 -:1 ${shift(r, 12)}:1 -:1 ${f}:2 ${c[1][2]}:3 -:1 ${shift(c[1][2], 12)}:1 -:1 ${lead}:2`;
}).join(' | ');
/** 口ずさめる節（はじめの8小節） */
const TUNE = ['-:2 F4:2 A4:2 C5:2 D5:3 C5:1 A4:4', '-:2 G4:2 A4:2 Db5:2 E5:4 -:2 Db5:2', 'D5:3 E5:1 F5:2 E5:4 C5:2 A4:4', 'Bb4:2 C5:2 D5:2 Eb5:4 D5:2 C5:4', '-:2 F4:2 A4:2 C5:2 D5:3 F5:1 A5:4', 'G5:3 E5:1 Db5:2 E5:4 -:2 A4:2 Db5:2'];
const HOME: Song = {
  bpm: 108, bars: 40, swing: 0.16, reverb: 0.26,
  parts: [
    { voice: 'epiano', gain: 0.62, pan: -0.22, notes: cut(0, ['#:3 -:3 #:2 -:3 #:1 -:2 #:2', '#:2 -:4 #:2 -:3 #:3 -:2'], '@:3 -:3 @:2 %:3 -:2 %:1 -:2') },
    { voice: 'guitar', gain: 0.38, pan: 0.5, notes: cut(1, ['-:2 #:1 -:1 -:2 #:1 #:1 -:2 #:1 -:1 -:2 #:1 -:1'], '-:2 @:1 -:1 -:2 @:1 @:1 -:2 %:1 -:1 -:2 %:1 -:1') },
    { voice: 'pad', gain: 0.1, pan: 0.15, notes: HOME_CHORDS.map((c) => (c.length === 1 ? `${c[0][0]}:16` : `${c[0][0]}:8 ${c[1][0]}:8`)).join(' | ') },
    { voice: 'bass', gain: 0.56, pan: 0, notes: HOME_BASS },
    { voice: 'flute', gain: 0.54, pan: 0.1, notes: [
      // A：節をひととおり聞かせる
      ...TUNE, 'D5:4 F5:2 E5:4 D5:2 B4:4', 'Bb4:2 A4:2 G4:2 A4:2 C5:8',
      // A：終わりだけ変えて、次の明るい所へ
      ...TUNE, 'D5:4 F5:2 E5:4 D5:2 B4:4', 'G4:2 A4:2 C5:4 A4:2 C5:2 Eb5:4',
      // B：鉄琴にゆずり、終わりで重なる
      ...rest(6), 'G5:3 E5:1 C5:4 Gb5:4 A5:4', 'Bb5:4 A5:2 F5:2 D5:4 E5:4',
      // C：間を取り、合いの手だけ
      ...rest(3), '-:8 G5:2 E5:2 C5:4', ...rest(3), '-:4 E5:2 G5:2 A5:2 G5:2 E5:4',
      // A：最後は少し高く
      ...TUNE, 'D5:4 F5:2 E5:4 G5:2 A5:4', 'F5:2 E5:2 D5:2 E5:2 C5:8',
    ].join(' | ') },
    { voice: 'vibes', gain: 0.52, pan: 0.34, notes: [
      // 節の切れ目に答える
      ...rest(1), '-:12 E5:2 G5:2', ...rest(1), '-:12 G5:2 A5:2', ...rest(2), '-:12 D6:2 B5:2', '-:10 E5:2 A5:4',
      ...rest(1), '-:12 E5:2 G5:2', ...rest(1), '-:12 G5:2 A5:2', ...rest(2), '-:12 D6:2 B5:2', '-:12 Gb5:4',
      // B：明るい節
      'D5:4 -:2 D5:2 F5:3 D5:1 Bb4:4', 'E5:4 -:2 D5:2 C5:3 A4:1 Bb4:4', 'A4:6 C5:2 E5:4 G5:4', 'G5:3 E5:1 C5:4 Eb5:2 D5:2 C5:2 A4:2',
      'Bb4:4 -:2 D5:2 F5:3 G5:1 A5:4', 'G5:4 E5:2 D5:2 E5:8', 'E5:3 C5:1 A4:4 Eb5:4 Gb5:4', 'F5:4 F5:2 D5:2 Bb4:4 Bb4:4',
      // C：高い所で静かに
      'D5:2 F5:2 A5:2 C6:6 A5:4', 'F5:8 -:8', 'E5:2 G5:2 C6:2 B5:6 G5:4', 'E5:8 -:8', 'D5:2 F5:2 A5:2 Bb5:6 A5:4', 'F5:8 D5:8', 'E5:2 G5:2 A5:2 Bb5:6 A5:4', 'G5:8 -:8',
      ...rest(1), '-:12 E5:2 G5:2', ...rest(1), '-:12 G5:2 A5:2', ...rest(2), '-:12 D6:2 B5:2', '-:10 E5:2 A5:4',
    ].join(' | ') },
    { voice: 'strings', gain: 0.17, pan: -0.3, notes: [
      ...rest(8),
      'A4:16', 'G4:16', 'A4:16', 'G4:8 A4:8', 'A4:16', 'G4:8 Db5:8', 'C5:8 B4:8', 'C5:8 Gb4:8',
      'Bb4:16', 'G4:16', 'G4:16', 'G4:8 Gb4:8', 'F4:8 G4:8', 'Bb4:16', 'G4:8 Gb4:8', 'F4:8 E4:8',
      ...rest(4), 'D5:16', 'Bb4:16', 'G4:16', 'Bb4:8 C5:8',
      'D5:16', 'Db5:16', 'C5:16', 'Bb4:8 A4:8', 'D5:16', 'Db5:16', 'C5:8 B4:8', 'Bb4:8 G4:8',
    ].join(' | ') },
    // 金管：Bと最後のAだけ、短く締める
    { voice: 'brass', gain: 0.36, pan: 0.28, notes: [
      ...rest(16),
      ...rest(1), '-:10 Bb4+D5:1 -:1 Bb4+E5:2 -:2', ...rest(1), '-:10 A4+C5:1 -:1 C5+Eb5:2 -:2', ...rest(1), '-:10 Bb4+D5:1 -:1 Bb4+E5:2 -:2', ...rest(1), '-:12 Bb4+E5:3 -:1',
      ...rest(8),
      ...rest(1), '-:14 Db5+G5:2', ...rest(1), '-:14 A4+Eb5:2', ...rest(1), '-:14 Db5+G5:2', ...rest(1), '-:12 Bb4+E5:3 -:1',
    ].join(' | ') },
  ],
  drums: {
    i: { kick: 'X.....x...x.....', rim: '....X.......X...', hat: 'x.o.x.o.x.o.x.o.', shaker: 'xoxoxoxoxoxoxoxo' },
    a: { kick: 'X.....x.X.x.....', snare: '....x..o.o..x..o', hat: 'x.ooxxo.x.oox.o.', shaker: 'xoxoxoxoxoxoxoxo' },
    b: { kick: 'X..x..x.X.x.....', snare: '....X..o.o..X..o', hat: 'x.xox.x.x.xox...', open: '..............x.', shaker: 'xoxoxoxoxoxoxoxo' },
    c: { kick: 'X.........x.....', rim: '....x.......x...', shaker: 'xoxoxoxoxoxoxoxo' },
    f: { kick: 'X.....x.X.......', snare: '....X..o..x.XxoX', hat: 'x.xox.x.x.......' },
    s: { kick: 'X..x..x.X.x.....', snare: '....X..o.o..X..o', hat: '..xox.x.x.xox...', cymbal: 'X...............', shaker: 'xoxoxoxoxoxoxoxo' },
  },
  drumPlan: 'i i i i i i i i a a a a a a a f s b b b b b b f c c c c c c c f s b b b b b b f',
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

// ---------- ドラフト会議：宮廷の広間のような、優雅な曲（ニ長調。独奏のバイオリン・チェンバロ・フルート・弦） ----------
/** チェンバロの分散和音：小節ごとに、和音が1つか2つ */
const DRAFT_CHORDS: string[][] = [
  ['D4+F#4+A4+D5'], ['C#4+E4+A4+C#5'], ['B3+D4+F#4+B4'], ['A3+C#4+F#4+A4'], ['B3+D4+G4+B4'], ['A3+D4+F#4+A4'], ['B3+E4+G4+B4', 'A3+C#4+E4+G4'], ['A3+D4+F#4+D5'],
  ['D4+F#4+A4+D5'], ['B3+D4+G4+B4'], ['C#4+E4+G4+A4'], ['D4+F#4+A4+D5'], ['B3+D4+F#4+B4'], ['B3+D4+E4+G#4'], ['C#4+E4+A4+C#5', 'B3+D4+E4+G#4'], ['C#4+E4+A4+C#5'],
  ['C#4+E4+G4+A4'], ['D4+F#4+A4+D5'], ['B3+D#4+F#4+A4'], ['B3+E4+G4+B4'], ['C#4+E4+G4+A4'], ['A3+D4+F#4+A4'], ['B3+D4+G4+B4', 'B3+D4+E4+G#4'], ['C#4+E4+G4+A4'],
  ['D4+F#4+A4+D5'], ['C#4+E4+A4+C#5'], ['B3+D4+F#4+B4'], ['A3+C#4+F#4+A4'], ['B3+D4+G4+B4'], ['A3+D4+F#4+A4'], ['B3+D4+G4+B4', 'A3+C#4+E4+G4'], ['A3+D4+F#4+D5'],
];
const roll = (c: string, order: number[], len: number) => order.map((i) => `${c.split('+')[i]}:${len}`).join(' ');
const DRAFT_HARPSI = DRAFT_CHORDS.map((c, n) => {
  // 後半は細かく転がして、きらびやかに
  const fine = n >= 8;
  const half = fine ? [0, 1, 2, 3, 2, 1, 2, 1] : [0, 2, 1, 2];
  return [c[0], c[1] ?? c[0]].map((x, i) => roll(x, i && !fine ? [3, 2, 1, 2] : half, fine ? 1 : 2)).join(' ');
}).join(' | ');
const DRAFT_LOW = [
  'D3:4 A3:4 F#3:4 D3:4', 'C#3:4 E3:4 A3:4 C#3:4', 'B2:4 F#3:4 D3:4 B2:4', 'A2:4 C#3:4 F#3:4 A2:4', 'G2:4 D3:4 B2:4 G2:4', 'F#2:4 A2:4 D3:4 F#2:4', 'E2:4 G2:4 A2:4 C#3:4', 'D3:4 A2:4 D2:8',
  'D3:4 F#3:4 A3:4 F#3:4', 'B2:4 D3:4 G3:4 B2:4', 'C#3:4 E3:4 A3:4 C#3:4', 'D3:4 F#3:4 D3:4 C#3:4', 'B2:4 D3:4 F#3:4 B2:4', 'G#2:4 B2:4 E3:4 G#2:4', 'A2:4 C#3:4 E3:4 E2:4', 'A2:4 E3:4 A2:8',
  'A2:4 C#3:4 E3:4 A2:4', 'D3:4 F#3:4 A3:4 D3:4', 'D#3:4 F#3:4 B3:4 D#3:4', 'E3:4 G3:4 B3:4 E3:4', 'C#3:4 E3:4 A3:4 C#3:4', 'D3:4 A3:4 F#3:4 D3:4', 'G2:4 B2:4 G#2:4 B2:4', 'A2:4 E3:4 C#3:4 A2:4',
  'D3:4 A3:4 F#3:4 D3:4', 'C#3:4 E3:4 A3:4 C#3:4', 'B2:4 F#3:4 D3:4 B2:4', 'A2:4 C#3:4 F#3:4 A2:4', 'G2:4 D3:4 B2:4 G2:4', 'F#2:4 A2:4 D3:4 F#2:4', 'G2:4 B2:4 A2:4 C#3:4', 'D3:4 A2:4 D2:8',
];
const MINUET = ['F#5:4 A5:4 F#5:3 E5:1 D5:4', 'E5:4 A5:4 E5:3 D5:1 C#5:4', 'D5:4 F#5:4 D5:3 C#5:1 B4:4', 'C#5:6 B4:1 A4:1 C#5:4 F#5:4'];
const DRAFT: Song = {
  bpm: 88, bars: 32, swing: 0, reverb: 0.42,
  parts: [
    { voice: 'violin', gain: 0.54, pan: -0.12, notes: [
      ...MINUET, 'B4:3 C#5:1 D5:4 G5:4 F#5:2 E5:2', 'F#5:4 A5:4 D5:4 F#5:4', 'G5:3 F#5:1 E5:4 C#5:3 D5:1 E5:2 C#5:2', 'D5:12 -:4',
      'A5:4 F#5:2 G5:2 A5:4 B5:2 A5:2', 'G5:4 B5:4 G5:3 F#5:1 G5:4', 'E5:2 F#5:2 G5:4 E5:3 D5:1 C#5:4', 'D5:4 F#5:4 A5:8', 'B5:4 F#5:2 G5:2 F#5:4 D5:4', 'E5:4 G#5:4 B5:3 A5:1 G#5:4', 'A5:4 E5:4 D5:3 C#5:1 B4:4', 'A4:12 -:4',
      // 中ほどはフルートにゆずり、下で支える
      'A4:8 C#5:8', 'A4:8 D5:8', 'B4:8 D#5:8', 'B4:8 E5:8', 'G4:8 A4:8', 'A4:8 F#4:8', 'G4:8 B4:8', 'A4:4 C#5:4 E5:4 G5:4',
      ...MINUET, 'B5:3 A5:1 G5:4 D5:4 G5:4', 'A5:3 G5:1 F#5:4 D5:4 F#5:4', 'G5:4 E5:2 F#5:2 E5:3 D5:1 C#5:4', 'D5:12 -:4',
    ].join(' | ') },
    { voice: 'flute', gain: 0.31, pan: 0.28, notes: [
      ...rest(7), '-:8 A5:3 G5:1 F#5:4', ...rest(7), '-:4 C#5:4 E5:4 G5:4',
      'C#5:3 D5:1 E5:4 G5:3 F#5:1 E5:4', 'F#5:3 E5:1 D5:4 A5:8', 'D#5:3 E5:1 F#5:4 A5:3 G5:1 F#5:4', 'G5:3 F#5:1 E5:4 B5:8', 'A5:3 G5:1 E5:4 C#5:3 D5:1 E5:4', 'F#5:4 D5:4 A4:4 D5:4', 'B4:4 D5:4 E5:4 D5:4', 'C#5:4 E5:4 A5:4 E5:4',
      // 最後は、バイオリンの節に3度・6度で寄りそう
      'D5:4 F#5:4 D5:3 C#5:1 A4:4', 'C#5:4 E5:4 C#5:3 B4:1 A4:4', 'B4:4 D5:4 B4:3 A4:1 F#4:4', 'A4:6 G4:1 F#4:1 A4:4 C#5:4', 'G5:3 F#5:1 D5:4 B4:4 D5:4', 'F#5:3 E5:1 D5:4 A4:4 D5:4', 'B4:4 G4:2 A4:2 G4:4 E4:4', 'F#4:12 -:4',
    ].join(' | ') },
    { voice: 'strings', gain: 0.2, pan: 0.2, notes: [
      'D5:8 A4:8', 'C#5:8 A4:8', 'B4:8 F#4:8', 'A4:8 C#5:8', 'G4:8 B4:8', 'A4:8 A4:8', 'B4:8 G4:8', 'F#4:12 -:4',
      'F#4:4 D4:12', 'D4:8 G4:8', 'E4:8 E4:8', 'F#4:16', 'D4:8 F#4:8', 'E4:8 D4:8', 'C#4:8 D4:8', 'C#4:16',
      'E4:16', 'F#4:16', 'F#4:16', 'G4:16', 'E4:16', 'D4:16', 'D4:16', 'E4:16',
      'F#4:8 A4:8', 'E4:8 A4:8', 'D4:8 F#4:8', 'C#4:8 F#4:8', 'D4:8 G4:8', 'D4:8 A4:8', 'D4:8 C#4:8', 'D4:12 -:4',
    ].join(' | ') },
    { voice: 'harpsi', gain: 0.36, pan: 0.38, notes: DRAFT_HARPSI },
    { voice: 'cello', gain: 0.36, pan: -0.05, notes: DRAFT_LOW.join(' | ') },
  ],
  drums: { n: {} },
  drumPlan: Array.from({ length: 32 }, () => 'n').join(' '),
};

export const SONGS: Record<SongKey, Song> = { home: HOME, live: LIVE, draft: DRAFT };

/** 音量の段階。初めは「小」 */
export const BGM_LEVELS = [['off', 'なし', 0], ['low', '小', 0.35], ['mid', '中', 0.65], ['high', '大', 1]] as const;
export type BgmLevel = (typeof BGM_LEVELS)[number][0];
export const BGM_DEFAULT: BgmLevel = 'low';
/** 曲の切り替えにかける秒数と、試合が終わった後の速報の曲の小ささ */
export const BGM_FADE = 0.9;
export const BGM_AFTER_GAME = 0.4;
