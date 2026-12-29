// 球団の名前・略称・ロゴ・色・球場名を変える（設立の確認の画面と、始めた後の「球団」の設定で使う）。強さや本拠地には関係しない
import { LOGO_TEXT_MAX, SHORT_NAME_MAX, STADIUM_NAME_MAX, TEAM_NAME_MAX } from '../config/founding';
import type { Logo, Team } from './types';

/** 変えられる項目。色はロゴの色と同じにする */
export interface TeamLook { name: string; shortName: string; stadium: string; logo: Logo }

export const lookOf = (t: Team): TeamLook => ({ name: t.name, shortName: t.shortName, stadium: t.stadium.name, logo: { ...t.logo, main: t.colorMain, sub: t.colorSub } });

/** 使えない内容なら、その理由（ほかの球団と同じ名前だと、順位表などで見分けられない） */
export function lookProblem(teams: readonly Team[], id: number, x: TeamLook): string | null {
  const [name, short] = [x.name.trim(), x.shortName.trim()];
  if (!name) return '球団名を入れてください';
  if (!short) return '略称を入れてください';
  if (!x.stadium.trim()) return '球場名を入れてください';
  // もともと同じだった略称などは、そのままでも、ほかの項目を変えられるようにする
  const now = teams.find((t) => t.id === id);
  const same = teams.find((t) => t.id !== id && (t.name === name && now?.name !== name || t.shortName === short && now?.shortName !== short));
  return same ? `${same.name === name ? '球団名' : '略称'}が、${same.name}（${same.shortName}）と同じです` : null;
}

/** 内容を書き換える。できないときは理由を返し、何も変えない */
export function editTeam(teams: readonly Team[], id: number, x: TeamLook): string | null {
  const t = teams.find((y) => y.id === id);
  if (!t) return '球団が見つかりません';
  const why = lookProblem(teams, id, x);
  if (why) return why;
  t.name = x.name.trim().slice(0, TEAM_NAME_MAX);
  t.shortName = x.shortName.trim().slice(0, SHORT_NAME_MAX);
  t.stadium.name = x.stadium.trim().slice(0, STADIUM_NAME_MAX);
  t.logo = { ...x.logo, text: x.logo.text.trim().slice(0, LOGO_TEXT_MAX) };
  t.colorMain = x.logo.main;
  t.colorSub = x.logo.sub;
  return null;
}
