// 折りたためる欄（「お知らせ」と同じ形）。開いたか閉じたかは端末に覚え、次に見たときも同じにする
const KEY = 'yakyu-fold';
const load = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
const saved = load();

/** 見出しを押すと開く欄。note は、閉じていても見える一言。open は初めて見るときの形 */
export function fold(key: string, title: string, body: string, o: { open?: boolean; note?: string; cls?: string } = {}): string {
  const first = !!o.open;
  return `<details class="card fold ${o.cls ?? ''}" data-fold="${key}" data-first="${first ? 1 : 0}" ${saved[key] ?? first ? 'open' : ''}><summary><b>${title}</b>${o.note ? `<span class="fold-note">${o.note}</span>` : ''}</summary><div class="fold-body">${body}</div></details>`;
}

/** 起動のとき1回だけ呼ぶ */
export function installFold(): void {
  // 開閉の知らせは親へ伝わらないので、先回りして受け取る
  document.addEventListener('toggle', (e) => {
    const d = e.target as HTMLDetailsElement;
    const key = d.dataset?.fold;
    if (!key || (saved[key] ?? d.dataset.first === '1') === d.open) return;
    saved[key] = d.open;
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* 覚えられなくても遊べる */ }
  }, true);
}
