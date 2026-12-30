// ゲームの中の確認と知らせの小窓。
// iPhoneの標準の小窓（confirm・alert）は、出したときにBGMが止まってしまうことがあるので、使わない

interface Item { text: string; labels: string[]; done: (picked: number) => void }
const queue: Item[] = [];
let open = false;
/** 出してすぐの続けて押した分は受け付けない（ミリ秒） */
const GUARD = 250;

function next(): void {
  const item = queue.shift();
  if (!item) return;
  open = true;
  const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const root = document.createElement('div');
  root.className = 'ask-over';
  root.innerHTML = '<div class="ask-box" role="alertdialog" aria-modal="true"><p class="ask-text"></p><div class="ask-btns"></div></div>';
  root.querySelector('.ask-text')!.textContent = item.text;
  root.firstElementChild!.setAttribute('aria-label', item.text);
  const btns = root.querySelector<HTMLElement>('.ask-btns')!;
  btns.classList.toggle('ask-col', item.labels.length > 2);
  const at = performance.now();
  item.labels.forEach((label, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (i) b.className = 'sub';
    b.addEventListener('click', () => {
      if (!open || performance.now() - at < GUARD) return;
      root.remove();
      open = false;
      if (before?.isConnected) before.focus({ preventScroll: true });
      item.done(i);
      if (!open) next();
    });
    btns.append(b);
  });
  document.body.append(root);
  btns.querySelector('button')!.focus({ preventScroll: true });
}

/** 選択肢から1つ選んでもらう。選んだ番号（0から）を返す */
export const choose = (text: string, labels: string[]): Promise<number> => new Promise((done) => {
  queue.push({ text, labels, done });
  if (!open) next();
});
/** はい・いいえを聞く。「はい」なら true */
export const ask = async (text: string): Promise<boolean> => (await choose(text, ['はい', 'いいえ'])) === 0;
/** 知らせを出す（閉じるのを待たずに、後ろの画面は先へ進む） */
export const tell = (text: string): void => { void choose(text, ['OK']); };
/** 確認を待つ操作なら終わってから、そうでなければすぐに続きを行う */
export const andThen = (r: unknown, fn: () => void): void => { if (r instanceof Promise) void r.then(fn); else fn(); };
