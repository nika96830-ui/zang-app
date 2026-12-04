import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import * as billingEvents from '../supabase/functions/_shared/billing-events.js';

// Use the project's pinned TypeScript dependency; local offline verification may
// supply a global installation through NODE_PATH. No provider or database calls.
const requireLocal = createRequire(import.meta.url);
const ts = requireLocal('typescript');

test('billing webhook returns 503 when its secret is unset', async () => {
  const file = new URL('../supabase/functions/billing-webhook/index.ts', import.meta.url);
  const source = readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  let handler;
  const modules = {
    'https://deno.land/std@0.168.0/http/server.ts': { serve: fn => { handler = fn; } },
    'https://esm.sh/@supabase/supabase-js@2': {
      createClient: () => { throw new Error('Unexpected database access'); },
    },
    '../_shared/billing-events.js': billingEvents,
  };
  runInNewContext(outputText, {
    Deno: { env: { get: () => undefined } },
    Response,
    exports: {},
    require: name => {
      assert.ok(Object.hasOwn(modules, name), `Unexpected import: ${name}`);
      return modules[name];
    },
  });
  const response = await handler(new Request('http://local.test/billing-webhook', { method: 'POST', body: '{}' }));
  assert.equal(response.status, 503);
});
