import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const temp = mkdtempSync(join(tmpdir(), 'zang-zip-test-'));
after(() => rmSync(temp, { recursive: true, force: true }));
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '--strict', '--target', 'ES2022', '--module', 'commonjs', '--outDir', temp, fileURLToPath(new URL('../src/lib/meetingZip.ts', import.meta.url))]);
const { createTextZip, createMeetingZip, crc32, csvCell, ZIP_LABELS } = require(join(temp, 'meetingZip.js'));
function readStoredEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const files = new Map();
  let pos = 0;
  while (view.getUint32(pos, true) === 0x04034b50) {
    const size = view.getUint32(pos+18, true), nameSize = view.getUint16(pos+26, true), extra = view.getUint16(pos+28, true);
    const name = decoder.decode(bytes.slice(pos+30, pos+30+nameSize));
    const data = bytes.slice(pos+30+nameSize+extra, pos+30+nameSize+extra+size);
    assert.equal(crc32(data), view.getUint32(pos+14, true));
    files.set(name, new TextDecoder('utf-8', { ignoreBOM: true }).decode(data));
    pos += 30+nameSize+extra+size;
  }
  assert.equal(view.getUint32(pos,true),0x02014b50);
  assert.equal(view.getUint32(bytes.length-22,true),0x06054b50);
  assert.equal(view.getUint16(bytes.length-12,true),files.size);
  return files;
}
test('standard CRC-32', () => assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926));
test('reject unsafe paths, empty archives and oversized content', () => {
  assert.throws(() => createTextZip({'../escape.txt':'x'}));
  assert.throws(() => createTextZip({}));
  assert.throws(() => createTextZip({'x.txt':'x'.repeat(32*1024*1024)}));
});
test('CSV quotes and formula prefixes', () => {
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  for (const s of ['=1+1',' +1','-1','@SUM(1)','\tvalue','\r\n=1','＝1']) assert.ok(csvCell(s).startsWith('"\''), s);
});
for (const locale of Object.keys(ZIP_LABELS)) test('archive: '+locale, () => {
  const zip = createMeetingZip({id:'test',title:'Görüş — встреча — toplantı',created_at:'2026-12-01',updated_at:null,transcript:'Salam\nПривет\nMerhaba',summary:'Résumé',tasks:[{title:'=1+1',assignee:'A,"B"',due_date:null,completed:true}]},locale);
  const files=readStoredEntries(zip);
  assert.deepEqual([...files.keys()],['transcript.txt','summary.txt','tasks.csv','meeting.json']);
  assert.equal(files.get('transcript.txt'),'Salam\nПривет\nMerhaba');
  assert.equal(files.get('summary.txt'),'Résumé');
  assert.ok(files.get('tasks.csv').startsWith('\uFEFF'+csvCell(ZIP_LABELS[locale].title)));
  assert.ok(files.get('tasks.csv').includes('"\'=1+1","A,""B"""'));
  assert.equal(JSON.parse(files.get('meeting.json')).title,'Görüş — встреча — toplantı');
});
