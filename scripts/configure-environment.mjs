import { readFileSync, writeFileSync, chmodSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const config = JSON.parse(readFileSync(new URL('config/public-supabase.json', root), 'utf8'));
if (config.projectRef !== 'pdtsjtzmuxggbxvypcis' ||
    config.url !== `https://${config.projectRef}.supabase.co` ||
    !config.publishableKey.startsWith('sb_publishable_')) {
  throw new Error('Refusing an unexpected database or non-public client credential');
}
const expected = { VITE_SUPABASE_URL: config.url, VITE_SUPABASE_ANON_KEY: config.publishableKey };
for (const [name, value] of Object.entries(expected)) {
  if (process.env[name] && process.env[name].trim() !== value) {
    throw new Error(`${name} conflicts with ZANG main; correct the environment override before starting`);
  }
}
const path = fileURLToPath(new URL('.env', root));
let rows = existsSync(path) ? readFileSync(path, 'utf8').split(/\r?\n/) : [];
for (const [name, value] of Object.entries(expected)) {
  rows = rows.filter(row => !new RegExp(`^(?:export\\s+)?${name}\\s*=`).test(row.trim()));
  rows.push(`${name}=${value}`);
}
writeFileSync(path, rows.filter(Boolean).join('\n') + '\n', { mode: 0o600 });
chmodSync(path, 0o600);
console.log(`ZANG frontend configured for ${config.projectRef}; only public client values written`);
