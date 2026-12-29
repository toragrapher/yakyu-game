// ロゴと色の入力欄（自球団の設立と、ほかの球団の変更で使う）
import { LOGO_TEXT_MAX } from '../config/founding';
import { COLOR_CANDIDATES } from '../config/teams';
import type { Logo } from '../core/types';
import { esc } from './common';
import { MOTIF_LABEL, SHAPE_LABEL } from './logo';

const opt = (v: string, label: string, cur: string) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;

export function logoFields(l: Logo): string {
  return `<div class="row">
        <label>形 <select id="lg-shape">${(Object.keys(SHAPE_LABEL) as Logo['shape'][]).map((k) => opt(k, SHAPE_LABEL[k], l.shape)).join('')}</select></label>
        <label>模様 <select id="lg-motif">${(Object.keys(MOTIF_LABEL) as Logo['motif'][]).map((k) => opt(k, MOTIF_LABEL[k], l.motif)).join('')}</select></label>
      </div>
      <div class="row" style="margin-top:8px"><label>ロゴの文字 <input id="lg-text" value="${esc(l.text)}" maxlength="${LOGO_TEXT_MAX}" style="width:4em"></label><span class="muted small">${LOGO_TEXT_MAX}文字まで</span></div>
      <div class="row" style="margin-top:8px">
        <label>メイン <input type="color" id="lg-main" value="${l.main}"></label>
        <label>サブ <input type="color" id="lg-sub" value="${l.sub}"></label>
      </div>
      <div class="row" style="margin-top:8px">${COLOR_CANDIDATES.map(([m, s2], i) => `<button class="sub" data-color="${i}" aria-label="配色${i + 1}" style="min-height:32px;padding:2px;border-color:${m}"><span style="display:inline-block;width:18px;height:18px;background:${m};border-radius:4px"></span><span style="display:inline-block;width:10px;height:18px;background:${s2};border-radius:3px"></span></button>`).join('')}</div>
      <p class="muted small">メインとサブの色は、チームカラーとして画面にも使います。</p>`;
}

/** 入力欄の今の内容 */
export function readLogo(el: HTMLElement): Logo {
  const val = (id: string) => (el.querySelector<HTMLInputElement>(`#${id}`)?.value ?? '').trim();
  return { shape: val('lg-shape') as Logo['shape'], motif: val('lg-motif') as Logo['motif'], text: val('lg-text').slice(0, LOGO_TEXT_MAX), main: val('lg-main'), sub: val('lg-sub') };
}
