import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('retired direct checkout cannot create sessions or customers',()=>{const s=read('supabase/functions/create-checkout/index.ts');assert.match(s,/status: 410/);assert.doesNotMatch(s,/Stripe\(|checkout\.sessions|customers\.create|STRIPE_SECRET_KEY/);});
test('paused legacy webhook never mutates access or acknowledges unprocessed events',()=>{const s=read('supabase/functions/stripe-webhook/index.ts');assert.match(s,/status: 503/);assert.doesNotMatch(s,/\.from\(|\.rpc\(|Stripe\(/);});
test('migration bootstrap precedes usage and every migration has a timestamp',()=>{const n=readdirSync(new URL('../supabase/migrations/',import.meta.url)).sort();assert.equal(n[0],'20261121000000_base_schema.sql');assert.ok(n.every(x=>/^\d{14}_.+\.sql$/.test(x)));});
test('task ownership and truncate restrictions are versioned',()=>{const s=read('supabase/migrations/20261201154530_harden_tasks_meeting_ownership_rls.sql');assert.match(s,/WITH CHECK.*m\.user_id = \(select auth\.uid\(\)\)/s);assert.match(s,/REVOKE TRUNCATE/);assert.match(read('supabase/migrations/20261201155259_revoke_client_profile_truncate.sql'),/REVOKE TRUNCATE/);});
test('production origin is canonical, no old Zenk allowlist or implicit wildcard',()=>{const s=read('supabase/functions/process-meeting/index.ts');assert.match(s,/https:\/\/zang\.phoyenix\.com/);assert.doesNotMatch(s,/zenk-git-|seyra-chi|PR_PREVIEW_ORIGIN/);});
