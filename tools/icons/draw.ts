// アプリのアイコンの図案（SVG）。使い方： npx tsx tools/icons/draw.ts（このフォルダに a.svg・b.svg・c.svg を書き出す）
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const f = (n: number) => n.toFixed(1);

/** 野球ボール（中心 cx,cy・半径 r・傾き deg） */
function ball(cx: number, cy: number, r: number, deg: number): string {
  let s = `<g transform="translate(${cx} ${cy}) rotate(${deg})"><circle r="${r}" fill="url(#ball)"/>`;
  for (const side of [-1, 1]) {
    // 縫い目：ボールの外側に中心を持つ円の弧
    const ox = side * r * 1.32;
    const R = r * 0.94;
    const max = 0.76;
    const at = (a: number, rr: number) => [ox - side * rr * Math.cos(a), rr * Math.sin(a)];
    const [x0, y0] = at(-max, R);
    const [x1, y1] = at(max, R);
    s += `<path d="M${f(x0)} ${f(y0)} A${f(R)} ${f(R)} 0 0 ${side < 0 ? 1 : 0} ${f(x1)} ${f(y1)}" fill="none" stroke="#c8102e" stroke-width="${f(r * 0.035)}"/>`;
    for (let i = -5; i <= 5; i++) {
      const a = (i / 5.6) * max;
      const [mx, my] = at(a, R);
      for (const d of [-1, 1]) {
        const [ex, ey] = at(a - 0.075, R + d * r * 0.11);
        s += `<path d="M${f(mx)} ${f(my)} L${f(ex)} ${f(ey)}" stroke="#c8102e" stroke-width="${f(r * 0.045)}" stroke-linecap="round"/>`;
      }
    }
  }
  return `${s}</g>`;
}

const defs = `<defs>
<radialGradient id="ball" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#f1efe8"/><stop offset="1" stop-color="#a9a69c"/></radialGradient>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset="0.45" stop-color="#f2b632"/><stop offset="1" stop-color="#a86a08"/></linearGradient>
<linearGradient id="navy" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#173a86"/><stop offset="0.6" stop-color="#091634"/><stop offset="1" stop-color="#03060f"/></linearGradient>
<linearGradient id="trail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f2a900" stop-opacity="0"/><stop offset="1" stop-color="#ffd35a"/></linearGradient>
<linearGradient id="trailw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffd35a" stop-opacity="0.75"/><stop offset="1" stop-color="#ffd35a" stop-opacity="0"/></radialGradient>
</defs>`;
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${defs}${body}</svg>`;

/** 案A：剛速球。金の光の尾を引くボール */
function planA(): string {
  // 尾：ボールの後ろに向かって細くなる帯（傾けて描く）
  const bands: [number, number, number, string][] = [
    [-104, 330, 22, 'trail'], [-62, 430, 34, 'trailw'], [-8, 520, 52, 'trail'], [52, 440, 34, 'trail'], [98, 300, 20, 'trailw'],
  ];
  const tail = bands.map(([y, len, h, c]) => `<path d="M${-len} ${y} L0 ${y - h / 2} L0 ${y + h / 2} Z" fill="url(#${c})"/>`).join('');
  return svg(`<rect width="512" height="512" fill="url(#navy)"/>
    <circle cx="318" cy="200" r="270" fill="url(#glow)" opacity="0.55"/>
    <g transform="translate(318 200) rotate(-38)">${tail}</g>
    ${ball(318, 200, 138, 28)}`);
}

/** 案B：金のエンブレム。盾に、交差したバットとボール */
function planB(): string {
  const shield = 'M256 40 C312 78 378 92 440 90 C446 250 420 392 256 476 C92 392 66 250 72 90 C134 92 200 78 256 40 Z';
  const bat = (deg: number) => `<g transform="translate(256 262) rotate(${deg})">
    <path d="M-22 -176 Q0 -196 22 -176 L20 -60 Q14 30 9 150 L-9 150 Q-14 30 -20 -60 Z" fill="url(#gold)" stroke="#070d1f" stroke-width="7"/>
    <rect x="-16" y="146" width="32" height="15" rx="7" fill="url(#gold)" stroke="#070d1f" stroke-width="6"/></g>`;
  const star = (cx: number, cy: number, r: number) => `<polygon points="${Array.from({ length: 10 }, (_, k) => {
    const q = k % 2 ? r * 0.42 : r;
    const a = -Math.PI / 2 + (Math.PI / 5) * k;
    return `${f(cx + q * Math.cos(a))},${f(cy + q * Math.sin(a))}`;
  }).join(' ')}" fill="url(#gold)"/>`;
  return svg(`<rect width="512" height="512" fill="#05080f"/><circle cx="256" cy="230" r="300" fill="url(#glow)" opacity="0.28"/>
    <path d="${shield}" fill="url(#gold)"/>
    <path d="${shield}" fill="url(#navy)" transform="translate(256 258) scale(0.91) translate(-256 -258)"/>
    ${bat(42)}${bat(-42)}
    ${ball(256, 268, 88, 20)}
    ${star(256, 118, 32)}${star(256, 404, 20)}`);
}

/** 案C：ナイター。照明に浮かぶグラウンドとボール */
function planC(): string {
  const beam = (x: number, dx: number) => `<path d="M${x - 14} 66 L${x + 14} 66 L${x + dx + 130} 420 L${x + dx - 130} 420 Z" fill="#cfe0ff" opacity="0.13"/>`;
  const lamps = (x: number) => Array.from({ length: 6 }, (_, i) => `<circle cx="${x - 26 + (i % 3) * 26}" cy="${52 + Math.floor(i / 3) * 24}" r="10" fill="#fffbe6"/>`).join('');
  return svg(`<rect width="512" height="512" fill="url(#navy)"/>
    ${beam(92, 130)}${beam(420, -130)}
    <circle cx="92" cy="64" r="110" fill="url(#glow)"/><circle cx="420" cy="64" r="110" fill="url(#glow)"/>
    <path d="M256 560 L-60 300 Q256 170 572 300 Z" fill="#14713c"/>
    <path d="M256 560 L30 372 Q256 262 482 372 Z" fill="#b4713a"/>
    <path d="M256 520 L112 402 L256 322 L400 402 Z" fill="#1b8a4a"/>
    <path d="M-60 300 L256 560 L572 300" fill="none" stroke="#fff" stroke-width="7"/>
    ${lamps(92)}${lamps(420)}
    <circle cx="256" cy="232" r="210" fill="url(#glow)" opacity="0.7"/>
    ${ball(256, 232, 122, 24)}`);
}

const dir = dirname(fileURLToPath(import.meta.url));
for (const [k, s] of Object.entries({ a: planA(), b: planB(), c: planC() })) writeFileSync(join(dir, `${k}.svg`), s);
