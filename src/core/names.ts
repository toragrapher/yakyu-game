// 選手名の管理。引退選手も含めた全選手で、姓と名の組み合わせが重ならないようにする。
import { FAMILY_CHOICES, FAMILY_NAMES, GIVEN_NAMES } from '../config/names';
import { FOREIGN_NAMES } from '../config/foreign';
import type { Rng } from './rng';

export class NameRegistry {
  private used: Set<string>;
  /** 姓ごとの、使った回数 */
  private families = new Map<string, number>();

  constructor(used: Iterable<string> = []) {
    this.used = new Set(used);
    for (const n of this.used) this.count(n.split(' ')[0]);
  }

  private count(family: string): void {
    this.families.set(family, (this.families.get(family) ?? 0) + 1);
  }

  /** いくつか選び出した中で、いちばん使われていない姓 */
  private pickFamily(rng: Rng): string {
    let best = rng.pick(FAMILY_NAMES);
    for (let i = 1; i < FAMILY_CHOICES; i++) {
      const x = rng.pick(FAMILY_NAMES);
      if ((this.families.get(x) ?? 0) < (this.families.get(best) ?? 0)) best = x;
    }
    return best;
  }

  /** セーブ用の一覧 */
  toArray(): string[] {
    return [...this.used];
  }

  get size(): number {
    return this.used.size;
  }

  has(family: string, given: string): boolean {
    return this.used.has(`${family} ${given}`);
  }

  /** 助っ人外国人の名前（familyName が姓、givenName が名） */
  createForeign(rng: Rng, lang: 'en' | 'es'): { familyName: string; givenName: string } {
    const { given, family } = FOREIGN_NAMES[lang];
    let familyName = rng.pick(family);
    let givenName = rng.pick(given);
    for (let i = 0; i < 300 && this.has(familyName, givenName); i++) {
      familyName = rng.pick(family);
      givenName = rng.pick(given);
    }
    // 組み合わせを使い切ったら、名の頭文字を足して区別する
    while (this.has(familyName, givenName)) givenName = `${givenName}・${rng.pick([...'ABCDEFGHJKLMNPRSTW'])}`;
    this.used.add(`${familyName} ${givenName}`);
    return { familyName, givenName };
  }

  /** 未使用の名前を1つ作って登録する */
  create(rng: Rng): { familyName: string; givenName: string } {
    const total = FAMILY_NAMES.length * GIVEN_NAMES.length;
    if (this.used.size >= total) throw new Error('使える名前がなくなりました');
    // まずはランダムに試し、重なり続けたら順番に空きを探す
    for (let i = 0; i < 200; i++) {
      const familyName = this.pickFamily(rng);
      const givenName = rng.pick(GIVEN_NAMES);
      if (!this.has(familyName, givenName)) {
        this.used.add(`${familyName} ${givenName}`);
        this.count(familyName);
        return { familyName, givenName };
      }
    }
    const start = rng.int(0, total - 1);
    for (let k = 0; k < total; k++) {
      const idx = (start + k) % total;
      const familyName = FAMILY_NAMES[Math.floor(idx / GIVEN_NAMES.length)];
      const givenName = GIVEN_NAMES[idx % GIVEN_NAMES.length];
      if (!this.has(familyName, givenName)) {
        this.used.add(`${familyName} ${givenName}`);
        this.count(familyName);
        return { familyName, givenName };
      }
    }
    throw new Error('使える名前がなくなりました');
  }
}
