import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('Safari recording keeps MediaRecorder and its original MIME type', () => {
  const recording = source('src/pages/Record.tsx');
  const upload = source('src/services/ai.ts');
  assert.match(recording, /audio\/mp4/);
  assert.match(recording, /MediaRecorder\.isTypeSupported/);
  assert.match(recording, /new Blob\(chunksRef\.current/);
  assert.match(upload, /'audio\/mp4':'m4a'/);
  assert.match(upload, /functions\.invoke\('process-meeting'/);
});

test('upload rejects unsupported formats and files over 25 MB before storage', () => {
  const upload = source('src/services/ai.ts');
  assert.match(upload, /25 \* 1024 \* 1024/);
  assert.match(upload, /UNSUPPORTED_AUDIO_TYPE/);
  assert.ok(upload.indexOf('UNSUPPORTED_AUDIO_TYPE') < upload.indexOf('.upload(audioPath'));
});

test('server detects the real audio format and verifies duration before reserving quota', () => {
  const fn = source('supabase/functions/process-meeting/index.ts');
  assert.match(fn, /'audio\/mp4': 'm4a'/);
  assert.match(fn, /AUDIO_DURATION_UNAVAILABLE/);
  assert.match(fn, /durationSeconds = await verifyAudioDuration\(/);
  assert.ok(fn.indexOf('durationSeconds = await verifyAudioDuration(') < fn.indexOf("rpc('admit_zang_individual_ai_usage'"));
});

test('the limit message does not offer a purchase link until payments exist', () => {
  assert.doesNotMatch(source('src/pages/Record.tsx'), /to="\/settings"/);
});
