// 能力の名前と取り出し方（投手と野手で項目が違う）
import type { AbilityKey } from '../config/camp';
import type { Player } from './types';

export const ABILITY_NAME: Record<AbilityKey, string> = {
  contact: '巧打', power: '長打', speed: '走塁', defense: '守備', velocity: '速球', control: '制球', breaking: '変化球', stamina: '体力',
};

/** その選手の能力（投手なら投球の4つ、野手なら打撃・走塁・守備の4つ） */
export function abilitiesOf(p: Player): Record<string, number> {
  return (p.pitch ?? p.bat) as unknown as Record<string, number>;
}
