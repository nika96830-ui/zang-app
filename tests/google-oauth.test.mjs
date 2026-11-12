import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const authService = readFileSync(new URL('../src/services/auth.ts', import.meta.url), 'utf8');
const authPage = readFileSync(new URL('../src/pages/Auth.tsx', import.meta.url), 'utf8');

test('Google OAuth uses Supabase with the production redirect URL', () => {
  assert.match(authService, /signInWithOAuth\s*\(/);
  assert.match(authService, /provider:\s*['"]google['"]/);
  assert.match(authService, /redirectTo:\s*['"]https:\/\/zang-zangui\.vercel\.app['"]/);
  assert.match(authService, /if\s*\(error\)\s*throw\s+error/);
});

test('Google OAuth button supports pending and failure states', () => {
  assert.match(authPage, /type="button"[^>]*onClick=\{handleGoogleSignIn\}/);
  assert.match(authPage, /disabled=\{loading\s*\|\|\s*googleLoading\}/);
  assert.match(authPage, /setGoogleLoading\(true\)/);
  assert.match(authPage, /setGoogleLoading\(false\)/);
  assert.match(authPage, /setError\(/);
});
