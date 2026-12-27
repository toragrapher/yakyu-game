// 金額の入力欄：3桁ごとに「,」で区切って見せる
const digits = (s: string) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^0-9]/g, '');

/** 入力欄の文字を数にする（区切りや全角の数字も読む。空なら0） */
export const readMoney = (s: string | undefined): number => Number(digits(s ?? '') || 0);

/** 入力欄を作る。attr は data-offer="12" のような目印 */
export const moneyInput = (attr: string, value: number, width = '7em'): string =>
  `<input type="text" inputmode="numeric" autocomplete="off" class="money-in" ${attr} value="${value.toLocaleString('ja-JP')}" style="width:${width}">`;

/** ボタン1回で動く額（万円）：額が大きいほど大きく動く */
export const stepOf = (v: number): number => (v < 1000 ? 20 : v < 3000 ? 50 : v < 10000 ? 100 : v < 30000 ? 500 : 1000);
/** 1回分だけ動かした額。きりのよい額にそろえ、下限と上限を超えない */
export function stepMoney(v: number, dir: 1 | -1, min = 0, max = Infinity): number {
  // 境目から下げるときは、下の刻みを使う
  const s = stepOf(dir < 0 ? v - 1 : v);
  const next = dir > 0 ? (Math.floor(v / s) + 1) * s : (Math.ceil(v / s) - 1) * s;
  return Math.max(min, Math.min(max, next));
}

/** 上げ下げのボタンが付いた入力欄（年俸の提示用）。押し続けると続けて動く */
export const moneyStepper = (attr: string, value: number, min: number, max: number): string =>
  `<div class="money-step" data-min="${min}" data-max="${max}"><button type="button" class="sub" data-step="-1" aria-label="金額を下げる">▼</button>${moneyInput(attr, value, '100%')}<span class="ms-unit">万円</span><button type="button" class="sub" data-step="1" aria-label="金額を上げる">▲</button></div>`;

const HOLD_WAIT = 380;
const HOLD_EVERY = 80;
function bindSteppers(el: HTMLElement): void {
  el.querySelectorAll<HTMLElement>('.money-step').forEach((box) => {
    const input = box.querySelector<HTMLInputElement>('.money-in')!;
    box.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => {
      let timer = 0;
      let held = false;
      // 画面全体は描き直さず、欄の数字だけを変える（打ったときと同じ合図を出して、見込みなども書き直す）
      const move = () => {
        const v = stepMoney(readMoney(input.value), Number(b.dataset.step) as 1 | -1, Number(box.dataset.min), Number(box.dataset.max));
        if (v === readMoney(input.value)) return;
        input.value = v.toLocaleString('ja-JP');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const stop = () => { clearTimeout(timer); timer = 0; };
      const repeat = () => { if (!b.isConnected) return stop(); held = true; move(); timer = window.setTimeout(repeat, HOLD_EVERY); };
      b.addEventListener('pointerdown', () => { stop(); held = false; timer = window.setTimeout(repeat, HOLD_WAIT); });
      for (const e of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(e, stop);
      // 押し続けた後に指を離した分は、数えない
      b.addEventListener('click', () => { if (!held) move(); held = false; });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  });
}

/** 打つたびに区切り直す（カーソルは、右から数えて同じ数字の位置に戻す） */
export function bindMoneyInputs(el: HTMLElement): void {
  bindSteppers(el);
  el.querySelectorAll<HTMLInputElement>('.money-in').forEach((x) => x.addEventListener('input', (e) => {
    if (!e.isTrusted) return; // ボタンで動かした分は、もう区切ってある
    const right = digits(x.value.slice(x.selectionStart ?? x.value.length)).length;
    const d = digits(x.value);
    x.value = d ? Number(d).toLocaleString('ja-JP') : '';
    let pos = x.value.length;
    for (let n = 0; n < right && pos > 0;) if (/[0-9]/.test(x.value[--pos])) n++;
    x.setSelectionRange(pos, pos);
  }));
}
