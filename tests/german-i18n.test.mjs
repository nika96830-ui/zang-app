import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('German dictionary has the same explicit keys as Russian', () => {
  const source = read('src/i18n/messages.ts').replace(/\r\n/g,'\n');
  const ru = source.split('const ru = {')[1].split('\n};')[0];
  const de = JSON.parse(source.split('const de: Messages = ')[1].split(';\n\nexport const DICTS')[0]);
  const keys = [...ru.matchAll(/\b(\w+):\s*(?:'|\{)/g)].map(m => m[1]);
  const walk = obj => Object.entries(obj).flatMap(([k,v]) => [k, ...(typeof v === 'object' ? walk(v) : [])]);
  assert.deepEqual(walk(de).sort(), keys.sort());
  assert.match(source, /\{ az, en, tr, ru, de \}/);
});
test('German is selectable, persisted and accepted for transcription', () => {
  assert.match(read('src/i18n/types.ts'), /code: 'de'/);
  assert.match(read('src/i18n/types.ts'), /de: 'de-DE'/);
  assert.match(read('src/i18n/I18nProvider.tsx'), /localStorage.setItem\(STORAGE_KEY, next\)/);
  assert.match(read('src/pages/Landing.tsx'), /const lang = locale/);
  assert.match(read('src/pages/Legal.tsx'), /locale === 'de' \? deDocs : docs/);
  assert.match(read('supabase/functions/process-meeting/index.ts'), /'az', 'de'\].includes\(language\)/);
});
