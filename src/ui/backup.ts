// タイトル画面の「セーブの控え」
import { ask, tell } from './ask';
import { makeBackup, readBackup, restoreBackup } from '../save/backup';
import { SLOT_COUNT } from '../save/db';
import { app } from './app';
import { esc } from './common';

const nameOf = (slot: number) => app.saves?.[slot - 1]?.label.split('｜')[0] ?? '空き';

export function backupCard(): string {
  const saves = app.saves ?? [];
  const used = saves.flatMap((m, i) => (m ? [i + 1] : []));
  const empty = saves.findIndex((m) => !m) + 1;
  const slots = Array.from({ length: SLOT_COUNT }, (_, i) => i + 1);
  return `<details class="card" id="bk"><summary><b>セーブの控え</b></summary>
    <p class="small">セーブをファイルに書き出して、iPhoneの「ファイル」などに置いておけます。機種を変えたときや、セーブが消えたときに戻せます。</p>
    ${used.length ? `<div class="small"><b>書き出す</b></div>${used.map((s) => `<button class="sub" data-bk-out="${s}" style="width:100%;margin-top:6px">セーブ${s}（${esc(nameOf(s))}）を書き出す</button>`).join('')}` : ''}
    <div class="small" style="margin-top:12px"><b>控えから戻す</b></div>
    <div class="row" style="margin-top:6px"><label class="small">入れる枠 <select id="bk-slot">${slots.map((s) => `<option value="${s}" ${s === (empty || 1) ? 'selected' : ''}>${s}（${esc(nameOf(s))}）</option>`).join('')}</select></label>
      <button class="sub" id="bk-in">ファイルを選ぶ</button><input type="file" id="bk-file" accept=".json,application/json" hidden></div></details>`;
}

/** iPhoneでは共有の画面（「"ファイル"に保存」など）、使えない端末ではダウンロードで渡す */
async function hand(name: string, text: string): Promise<void> {
  const file = new File([text], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function bindBackup(el: HTMLElement): void {
  el.querySelectorAll<HTMLButtonElement>('[data-bk-out]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { const f = await makeBackup(Number(b.dataset.bkOut)); await hand(f.name, f.text); } catch (e) { tell(`書き出せませんでした（${e instanceof Error ? e.message : e}）`); }
    b.disabled = false;
  }));
  const input = el.querySelector<HTMLInputElement>('#bk-file')!;
  el.querySelector('#bk-in')!.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const slot = Number(el.querySelector<HTMLSelectElement>('#bk-slot')!.value);
    try {
      const got = readBackup(await file.text());
      const old = app.saves?.[slot - 1];
      if (!await ask(old ? `セーブ${slot}の「${old.label}」を消して、控えの「${got.label}」で上書きしますか？\n（消したセーブは元に戻せません）` : `控えの「${got.label}」を、セーブ${slot}に入れますか？`)) return;
      await restoreBackup(got.world, slot);
      app.saves = null;
      app.refresh();
      tell(`セーブ${slot}に入れました。「続きから」で遊べます。`);
    } catch (e) { tell(`読み込めませんでした：${e instanceof Error ? e.message : e}\n今のセーブはそのまま残っています。`); }
  });
}
