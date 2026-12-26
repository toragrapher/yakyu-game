// 金額の入力欄：3桁ごとに「,」で区切って見せる
const digits = (s: string) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^0-9]/g, '');

/** 入力欄の文字を数にする（区切りや全角の数字も読む。空なら0） */
export const readMoney = (s: string | undefined): number => Number(digits(s ?? '') || 0);

/** 入力欄を作る。attr は data-offer="12" のような目印 */
export const moneyInput = (attr: string, value: number, width = '7em'): string =>
  `<input type="text" inputmode="numeric" autocomplete="off" class="money-in" ${attr} value="${value.toLocaleString('ja-JP')}" style="width:${width}">`;

/** 打つたびに区切り直す（カーソルは、右から数えて同じ数字の位置に戻す） */
export function bindMoneyInputs(el: HTMLElement): void {
  el.querySelectorAll<HTMLInputElement>('.money-in').forEach((x) => x.addEventListener('input', () => {
    const right = digits(x.value.slice(x.selectionStart ?? x.value.length)).length;
    const d = digits(x.value);
    x.value = d ? Number(d).toLocaleString('ja-JP') : '';
    let pos = x.value.length;
    for (let n = 0; n < right && pos > 0;) if (/[0-9]/.test(x.value[--pos])) n++;
    x.setSelectionRange(pos, pos);
  }));
}
