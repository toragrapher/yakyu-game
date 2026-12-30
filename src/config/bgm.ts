// BGMの曲と音量（仮置き）。曲はこのゲームのために作ったもので、音はアプリの中で合成する
// 音符の書き方：「高さ:長さ」。長さは16分音符いくつ分か（4拍子の1小節＝16）。「-」は休み。小節は「|」で区切る

/** ふだんの画面、試合速報、ドラフト会議 */
export type SongKey = 'home' | 'live' | 'draft';
/** 音色：ベース、金管の合いの手、トランペット、サックス、ピアノ、鉄琴 */
export type SynthVoice = 'bass' | 'brass' | 'trumpet' | 'sax' | 'piano' | 'vibes';
/** 生の楽器に近い音（core/orchestra.ts）：バイオリン・ビオラ・チェロ・コントラバスの集まり、ホルン、フルート、チェンバロ */
export type OrchestraVoice = 'violins' | 'violas' | 'cellos' | 'basses' | 'horns' | 'flute' | 'harpsi';
export type Voice = SynthVoice | OrchestraVoice;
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
  /** 広い会場の響きにする */
  hall?: boolean;
  /** ティンパニ：[小節（1から）, 16分音符の位置, 音の高さ, 強さ] */
  timpani?: readonly (readonly [number, number, string, number])[];
  parts: Part[];
  /** 打楽器：小節ごとのパターンの名前。x＝鳴らす、X＝強く、o＝ごく弱く（1文字が16分音符） */
  drums: Record<string, Partial<Record<'kick' | 'snare' | 'hat' | 'ride' | 'taiko' | 'clap' | 'whistle' | 'cymbal', string>>>;
  drumPlan: string;
}

/** 和音を、1小節の刻みの形にする */
const comp = (chord: string, shape: string) => shape.replace(/#(?=:)/g, chord);
const each = (chords: string[], shapes: string[]) => chords.map((c, i) => comp(c, shapes[i % shapes.length])).join(' | ');
const rest = (n: number) => Array.from({ length: n }, () => '-:16');

/** 音の名前と高さ（半音の番号）の行き来。ベースの経過音を作るのに使う */
const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const heightOf = (name: string): number => KEYS.indexOf(name.slice(0, -1)) + Number(name.slice(-1)) * 12;
const shift = (name: string, n: number): string => { const v = heightOf(name) + n; return `${KEYS[v % 12]}${Math.floor(v / 12)}`; };

// ---------- ふだんの画面：開幕の日のような、華やかなビッグバンドのスイング（変ロ長調） ----------
// [ピアノと金管の和音, ベースの根音]
type Chord = [string, string];
const BB6: Chord = ['F3+Bb3+D4+G4', 'Bb1'];
const G7: Chord = ['F3+A3+B3+E4', 'G2'];
const CM7: Chord = ['Eb3+G3+Bb3+C4', 'C2'];
const F7: Chord = ['Eb3+A3+C4+G4', 'F2'];
const BB7: Chord = ['Ab3+D4+F4', 'Bb1'];
const EB6: Chord = ['G3+Bb3+C4+Eb4', 'Eb2'];
const D7: Chord = ['Gb3+A3+C4+E4', 'D2'];
const C7: Chord = ['E3+Bb3+D4', 'C2'];
const HOME_A = [BB6, G7, CM7, F7, BB7, EB6, F7, BB6];
const HOME_B = [D7, D7, G7, G7, C7, C7, F7, F7];
const HOME_C = [EB6, EB6, BB6, BB6, C7, C7, F7, F7];
/** 8小節ずつ：節 → 全員で節 → 盛り上がり → 節 → 鉄琴のソロ → サックスとトランペットの掛け合い → 全員で節 */
const HOME_CHORDS: Chord[] = [...HOME_A, ...HOME_A, ...HOME_B, ...HOME_A, ...HOME_A, ...HOME_C, ...HOME_A];
/** 歩くベース：根音から和音の音をたどり、最後の音で次の根音へ半音でつなぐ */
const HOME_BASS = HOME_CHORDS.map(([, r], i) => {
  const next = HOME_CHORDS[(i + 1) % HOME_CHORDS.length][1];
  const lead = shift(next, heightOf(r) + 7 > heightOf(next) ? 1 : -1);
  const [t, f] = [shift(r, r === 'C2' && HOME_CHORDS[i] === CM7 ? 3 : 4), shift(r, 7)];
  return `${r}:4 ${i % 2 ? `${f}:4 ${t}:4` : `${t}:4 ${f}:4`} ${lead}:4`;
}).join(' | ');
/** 金管の合いの手（section ごとに形を変える） */
const HOME_BRASS = HOME_CHORDS.map(([c], i) => {
  const part = Math.floor(i / 8);
  if (part === 4) return '-:16';
  if (part === 2) return comp(c, i % 2 ? '-:2 #:2 -:4 #:2 -:6' : '#:4 -:2 #:3 -:7');
  if (part === 5) return i % 8 < 6 ? '-:16' : comp(c, '#:2 -:6 #:2 -:6');
  return i % 2 ? comp(c, '-:6 #:2 -:4 #:2 -:2') : '-:16';
}).join(' | ');
/** 節（サックス）と、その切れ目に応えるトランペット */
const HOME_TUNE = ['-:2 F4:2 Bb4:2 D5:4 Bb4:2 D5:4', 'F5:2 D5:4 B4:6 -:4', '-:2 G4:2 C5:2 Eb5:4 C5:2 Eb5:4', 'G5:2 Eb5:4 C5:6 -:4', 'F5:4 Ab5:2 F5:4 D5:2 Bb4:4', 'G5:4 Bb5:2 G5:4 Eb5:2 C5:4', 'A4:2 C5:2 Eb5:2 G5:4 F5:2 Eb5:4', 'D5:2 Bb4:6 -:8'];
const HOME_REPLY = [...rest(1), '-:12 G5:2 F5:2', ...rest(1), '-:12 A5:2 G5:2', ...rest(3), '-:8 F5:2 Bb5:4 -:2'];
/** 全員で吹くときの、上のトランペット */
const HOME_TOP = ['-:2 D5:2 F5:2 Bb5:4 F5:2 Bb5:4', 'D6:2 B5:4 G5:6 -:4', '-:2 Eb5:2 G5:2 C6:4 G5:2 C6:4', 'Eb6:2 C6:4 A5:6 -:4', 'D6:4 F6:2 D6:4 Bb5:2 F5:4', 'Bb5:4 G5:2 Bb5:4 G5:2 Eb5:4', 'C5:2 Eb5:2 A5:2 C6:4 A5:2 G5:4', 'F5:2 D5:6 F5:2 Bb5:4 -:2'];
const HOME: Song = {
  bpm: 164, bars: 56, swing: 0.32, reverb: 0.24,
  parts: [
    { voice: 'sax', gain: 0.56, pan: -0.2, notes: [
      ...HOME_TUNE, ...HOME_TUNE, ...rest(8), ...HOME_TUNE, ...rest(8),
      'G4:4 Bb4:2 C5:6 Eb5:4', ...rest(1), 'F4:4 Bb4:2 D5:6 F5:4', ...rest(1), 'E4:4 G4:2 Bb4:6 C5:4', ...rest(1), 'A4:4 C5:4 Eb5:4 G5:4', 'F5:2 Eb5:2 C5:2 A4:2 F4:4 -:4',
      ...HOME_TUNE,
    ].join(' | ') },
    { voice: 'trumpet', gain: 0.46, pan: 0.12, notes: [
      ...HOME_REPLY, ...HOME_TOP,
      'A5:4 Gb5:2 A5:6 -:4', 'C6:2 A5:2 Gb5:4 D5:8', 'G5:4 F5:2 G5:6 -:4', 'B5:2 G5:2 F5:4 D5:8', 'G5:4 E5:2 G5:6 -:4', 'Bb5:2 G5:2 E5:4 C5:8', 'F5:4 Eb5:2 F5:4 G5:2 A5:4', 'C6:8 A5:4 F5:4',
      ...HOME_REPLY, ...rest(8),
      ...rest(1), 'G5:4 Eb5:2 Bb5:6 -:4', ...rest(1), 'F5:4 D5:2 Bb5:6 -:4', ...rest(1), 'E5:4 G5:2 Bb5:6 -:4', 'C5:4 Eb5:4 G5:4 A5:4', 'A5:2 G5:2 F5:2 Eb5:2 C5:4 -:4',
      ...HOME_TOP,
    ].join(' | ') },
    { voice: 'vibes', gain: 0.62, pan: 0.28, notes: [
      ...rest(32),
      'F5:2 D5:2 Bb4:2 D5:2 F5:4 G5:4', 'F5:2 E5:2 D5:2 B4:2 G4:4 -:4', 'G4:2 Bb4:2 C5:2 Eb5:2 G5:6 F5:2', 'Eb5:2 C5:2 A4:2 C5:2 G5:4 -:4',
      'Ab5:4 F5:2 D5:4 F5:2 Bb5:4', 'G5:2 Eb5:2 C5:2 Bb4:2 G4:4 C5:4', 'Eb5:2 G5:2 A5:2 C6:4 A5:2 G5:4', 'F5:4 D5:4 -:8',
      ...rest(16),
    ].join(' | ') },
    { voice: 'brass', gain: 0.6, pan: 0.32, notes: HOME_BRASS },
    { voice: 'piano', gain: 0.36, pan: -0.4, notes: each(HOME_CHORDS.map((c) => c[0]), ['#:3 -:3 #:2 -:8', '-:2 #:2 -:4 #:3 -:5']) },
    { voice: 'bass', gain: 0.34, pan: 0, notes: HOME_BASS },
  ],
  drums: {
    a: { ride: 'X...x.x.X...x.x.', hat: '....x.......x...', kick: 'x...o...o...o...', snare: '..........o.....' },
    f: { ride: 'X...x.x.X.......', hat: '....x...........', kick: 'x...o...x.....X.', snare: '........x.x.X.x.' },
    c: { cymbal: 'X...............', ride: '....x.x.X...x.x.', hat: '....x.......x...', kick: 'X...o...o...o...', snare: '..........o.....' },
    s: { cymbal: 'X...............', ride: '....x.x.X...x.x.', snare: '....X.......X...', kick: 'X.......x.......' },
    b: { ride: 'X...x.x.X...x.x.', snare: '....X.......X...', kick: 'X.......x.......' },
    q: { ride: 'x...x.x.x...x.x.', hat: '....x.......x...' },
    r: { ride: 'x...x.x.x.......', hat: '....x...........', snare: '..........o.x.x.' },
  },
  drumPlan: 'a a a f a a a f c a a f a a a f s b s b s b b f c a a f a a a f q q q q q q q r a a a a a a f f s a b f b b b f',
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
/** ビオラは和音の真ん中を、ホルンは後半で和音の土台を、長くのばして支える */
const inner = (pick: (c: string[]) => string) => DRAFT_CHORDS.map((c) => c.map((x) => `${pick(x.split('+'))}:${16 / c.length}`).join(' ')).join(' | ');
const octave = (name: string) => `${name.slice(0, -1)}${Number(name.slice(-1)) - 1}`;
/** コントラバス：チェロの1オクターブ下を、1拍目と3拍目に */
const DRAFT_DEEP = DRAFT_LOW.map((bar) => { const t = bar.split(' ').map((x) => x.split(':')); let at = 0; const on = new Map(t.map(([n, l]) => { const v = [at, n] as const; at += Number(l); return v; })); return on.has(8) ? `${octave(on.get(0)!)}:8 ${octave(on.get(8)!)}:8` : `${octave(on.get(0)!)}:16`; }).join(' | ');
const VIOLIN_1 = [
  ...MINUET, 'B4:3 C#5:1 D5:4 G5:4 F#5:2 E5:2', 'F#5:4 A5:4 D5:4 F#5:4', 'G5:3 F#5:1 E5:4 C#5:3 D5:1 E5:2 C#5:2', 'D5:12 -:4',
  'A5:4 F#5:2 G5:2 A5:4 B5:2 A5:2', 'G5:4 B5:4 G5:3 F#5:1 G5:4', 'E5:2 F#5:2 G5:4 E5:3 D5:1 C#5:4', 'D5:4 F#5:4 A5:8', 'B5:4 F#5:2 G5:2 F#5:4 D5:4', 'E5:4 G#5:4 B5:3 A5:1 G#5:4', 'A5:4 E5:4 D5:3 C#5:1 B4:4', 'A4:12 -:4',
  // 中ほどはフルートにゆずり、下で支える
  'A4:8 C#5:8', 'A4:8 D5:8', 'B4:8 D#5:8', 'B4:8 E5:8', 'G4:8 A4:8', 'A4:8 F#4:8', 'G4:8 B4:8', 'A4:4 C#5:4 E5:4 G5:4',
  ...MINUET, 'B5:3 A5:1 G5:4 D5:4 G5:4', 'A5:3 G5:1 F#5:4 D5:4 F#5:4', 'G5:4 E5:2 F#5:2 E5:3 D5:1 C#5:4', 'D5:12 -:4',
];
const DRAFT: Song = {
  bpm: 80, bars: 32, swing: 0, reverb: 0.4, hall: true,
  parts: [
    { voice: 'violins', gain: 0.66, pan: -0.4, notes: VIOLIN_1.join(' | ') },
    { voice: 'violins', gain: 0.34, pan: 0.1, notes: [
      'D5:8 A4:8', 'C#5:8 A4:8', 'B4:8 F#4:8', 'A4:8 C#5:8', 'G4:8 B4:8', 'A4:8 A4:8', 'B4:8 G4:8', 'F#4:12 -:4',
      'F#4:4 D4:12', 'D4:8 G4:8', 'E4:8 E4:8', 'F#4:16', 'D4:8 F#4:8', 'E4:8 D4:8', 'C#4:8 D4:8', 'C#4:16',
      'E4:16', 'F#4:16', 'F#4:16', 'G4:16', 'E4:16', 'D4:16', 'D4:16', 'E4:16',
      // 最後は、バイオリンの節の1オクターブ下を重ねて厚くする
      ...VIOLIN_1.slice(24).map((bar) => bar.replace(/[A-G]#?\d/g, octave)),
    ].join(' | ') },
    { voice: 'violas', gain: 0.35, pan: 0.3, notes: inner((c) => c[1]) },
    { voice: 'cellos', gain: 0.52, pan: 0.42, notes: DRAFT_LOW.join(' | ') },
    { voice: 'basses', gain: 0.46, pan: 0.5, notes: DRAFT_DEEP },
    { voice: 'horns', gain: 0.3, pan: -0.15, notes: [...rest(7), 'A3+D4:12 -:4', ...rest(4), ...inner((c) => `${octave(c[2])}+${c[0]}`).split(' | ').slice(12)].join(' | ') },
    { voice: 'flute', gain: 0.46, pan: 0.12, notes: [
      ...rest(7), '-:8 A5:3 G5:1 F#5:4', ...rest(7), '-:4 C#5:4 E5:4 G5:4',
      'C#5:3 D5:1 E5:4 G5:3 F#5:1 E5:4', 'F#5:3 E5:1 D5:4 A5:8', 'D#5:3 E5:1 F#5:4 A5:3 G5:1 F#5:4', 'G5:3 F#5:1 E5:4 B5:8', 'A5:3 G5:1 E5:4 C#5:3 D5:1 E5:4', 'F#5:4 D5:4 A4:4 D5:4', 'B4:4 D5:4 E5:4 D5:4', 'C#5:4 E5:4 A5:4 E5:4',
      // 最後は、バイオリンの節に3度・6度で寄りそう
      'D5:4 F#5:4 D5:3 C#5:1 A4:4', 'C#5:4 E5:4 C#5:3 B4:1 A4:4', 'B4:4 D5:4 B4:3 A4:1 F#4:4', 'A4:6 G4:1 F#4:1 A4:4 C#5:4', 'G5:3 F#5:1 D5:4 B4:4 D5:4', 'F#5:3 E5:1 D5:4 A4:4 D5:4', 'B4:4 G4:2 A4:2 G4:4 E4:4', 'F#4:12 -:4',
    ].join(' | ') },
    { voice: 'harpsi', gain: 0.75, pan: -0.1, notes: DRAFT_HARPSI },
  ],
  timpani: [
    [1, 0, 'D2', 0.6], [8, 0, 'D2', 0.55], [8, 4, 'A2', 0.4], [8, 8, 'D2', 0.6], [9, 0, 'D2', 0.5], [12, 0, 'D2', 0.45], [15, 8, 'E2', 0.45], [16, 0, 'A2', 0.6], [16, 8, 'A2', 0.4],
    // 最後の節へ向けて、だんだん強く連打する
    ...Array.from({ length: 16 }, (_, i) => [24, i, 'A2', 0.12 + i * 0.026] as const),
    [25, 0, 'D2', 0.85], [25, 8, 'D2', 0.4], [26, 0, 'A2', 0.5], [28, 0, 'A2', 0.4], [30, 0, 'D2', 0.5], [31, 8, 'A2', 0.6], [31, 12, 'A2', 0.45], [32, 0, 'D2', 0.85], [32, 8, 'D2', 0.5],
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
