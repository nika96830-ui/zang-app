import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('route pages are lazy-loaded instead of included in the entry bundle', () => {
  for (const name of ['Onboarding', 'Meetings', 'MeetingDetail', 'Record', 'Settings', 'OwnerRevenue', 'Auth', 'Landing']) {
    assert.match(app, new RegExp("import\\(['\"]\\./(?:pages|components)/" + name + "['\"]\\)"), name + ' must be loaded by dynamic import');
    assert.doesNotMatch(app, new RegExp("from ['\"]\\./(?:pages|components)/" + name + "['\"]"), name + ' must not be statically imported');
  }
});

test('lazy pages render under a Suspense fallback', () => {
  assert.match(app, /<Suspense\s+fallback=/);
});
