// 標準の小窓（confirm・alert・prompt）は、iPhoneでBGMが止まることがあるので使わない
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../src');
const code = (f: string) => readFileSync(join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

describe('確認と知らせの小窓', () => {
  const files = (readdirSync(ROOT, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
  it('標準の小窓を使っていない', () => {
    expect(files.filter((f) => /\b(confirm|alert|prompt)\(/.test(code(f)))).toEqual([]);
  });
  it('確認の答えを、必ず待ってから進む', () => {
    const bad = files.filter((f) => f !== 'ui/ask.ts').flatMap((f) => code(f).split('\n').filter((l) => /(?<!await |return |\|\| )\b(ask|choose|confirmPromises|confirmVisits|settleLocker|autumnSkipOk)\(/.test(l) && !/function |import /.test(l)).map((l) => `${f}: ${l.trim().slice(0, 80)}`));
    expect(bad).toEqual([]);
  });
});
