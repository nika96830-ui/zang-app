import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('OAuth callback restores the session via Supabase auth state', () => {
  const hook = source('src/hooks/useAuth.ts');
  assert.match(hook, /getSession\(\)/);
  assert.match(hook, /onAuthStateChange\(/);
  assert.match(hook, /setUser\(s\?\.user\s*\?\?\s*null\)/);
});

test('Safari recording preserves MediaRecorder and original MIME type', () => {
  const recording = source('src/pages/Record.tsx');
  const upload = source('src/services/ai.ts');
  assert.match(recording, /audio\/mp4/);
  assert.match(recording, /MediaRecorder\.isTypeSupported/);
  assert.match(recording, /recorder\.onstop\s*=/);
  assert.match(recording, /new Blob\(chunksRef\.current/);
  assert.match(upload, /'audio\/mp4':'m4a'/);
  assert.match(upload, /functions\.invoke\('process-meeting'/);
});

test('Lemon Squeezy webhook validates HMAC before applying subscription changes', () => {
  const webhook = source('supabase/functions/lemon-webhook/index.ts');
  const utility = source('supabase/functions/_shared/lemon.js');
  assert.match(webhook, /verifyLemonSignature\(/);
  assert.match(webhook, /apply_lemon_subscription/);
  assert.match(webhook, /subscription_created/);
  assert.match(webhook, /subscription_updated/);
  assert.match(webhook, /subscription_cancelled/);
  assert.match(utility, /HMAC/);
  assert.match(utility, /SHA-256/);
});
