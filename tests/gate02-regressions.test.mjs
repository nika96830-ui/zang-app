import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
const require = createRequire(import.meta.url), ts = require('typescript');
const root = fileURLToPath(new URL('../', import.meta.url));
const source = p => readFileSync(resolve(root, p), 'utf8');
function load(p, modules = {}, globals = {}) {
    const out = ts.transpileModule(source(p), { fileName: p, reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
    assert.equal(out.diagnostics?.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0, p);
    const exp = {};
    runInNewContext(out.outputText, { exports: exp, require: name => { assert.ok(Object.hasOwn(modules, name), 'Unexpected module ' + name); return modules[name]; }, ...globals }, { filename: p, timeout: 2000 });
    return exp;
}
const { pricingForLocale } = load('src/lib/pricing.ts');
const { DICTS } = load('src/i18n/messages.ts');
const { recordingDownloadName } = load('src/lib/recordingDraft.ts');
const zip = load('src/lib/meetingZip.ts', {}, { TextEncoder, Uint8Array, Uint32Array, DataView });
const flatten = (o, p = '') => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => typeof v === 'object' ? Object.entries(flatten(v, p + k + '.')) : [[p + k, v]]));
const locales = ['az', 'de', 'en', 'ru', 'tr'];
test('all 5 dictionaries have all explicit keys and matching placeholders', () => {
    const ru = flatten(DICTS.ru);
    assert.ok(Object.keys(ru).length >= 126);
    assert.deepEqual(Object.keys(DICTS).sort(), locales);
    assert.doesNotMatch(source('src/i18n/messages.ts'), /\.\.\.ru\b/);
    const placeholders = s => (s.match(/\{\w+\}/g) || []).sort();
    for (const lang of locales) {
        const d = flatten(DICTS[lang]);
        assert.deepEqual(Object.keys(d).sort(), Object.keys(ru).sort());
        for (const k of Object.keys(ru)) {
            assert.ok(typeof d[k] === 'string' && d[k].trim());
            assert.deepEqual(placeholders(d[k]), placeholders(ru[k]), lang + ' ' + k);
            if (lang !== 'ru')
                assert.doesNotMatch(d[k], /[А-Яа-яЁё]/u, lang + ' ' + k);
        }
    }
});
test('public prices and payment-disabled hint remain present; public support email is shared by the legal pages and landing footer', () => {
    for (const l of locales) {
        const prices = pricingForLocale(l);
        const expected = {"az":[0,19,59,320,9],"en":[0,11.18,34.71,188.24,5.29],"de":[0,10.36,32.18,174.53,4.91],"tr":[0,572.29,1777.11,9638.55,271.08],"ru":[0,925.07,2872.58,15580.12,438.19]};
        const currency = { az:'AZN', en:'USD', tr:'TRY', ru:'RUB', de:'EUR' };
        const region = { az:'az-AZ', en:'en-US', tr:'tr-TR', ru:'ru-RU', de:'de-DE' };
        const formatter = new Intl.NumberFormat(region[l], {
            style: 'currency', currency: currency[l], minimumFractionDigits: 0, maximumFractionDigits: 2,
        });
        assert.deepEqual(
            [prices.starter, prices.freelanceMonthly, prices.teamMonthly, prices.teamAnnual, prices.topup],
            expected[l].map(value => l === 'tr'
                ? new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(value) + ' TL'
                : formatter.format(value)),
        );
        assert.ok(DICTS[l].settings.billingMonth);
    }
    const legal = source('src/pages/Legal.tsx'), landing = source('src/pages/Landing.tsx');
    assert.match(legal, /const DOMAIN = 'zang\.phoyenix\.com'/);
    assert.doesNotMatch(legal, /seyra-chi\.vercel\.app/);
    assert.equal(load('src/lib/support.ts').SUPPORT_EMAIL, 'zang.support@phoyenix.com');
    assert.match(legal, /import \{ SUPPORT_EMAIL \} from '\.\.\/lib\/support'/);
    assert.match(landing, /href=\{`mailto:\$\{SUPPORT_EMAIL\}`\}/);
    assert.match(legal, /GERCON GmbH/);
    assert.doesNotMatch(landing, /tariffCards|billing-copy/);
    assert.match(landing, /geplant/);
});
test('original container name is respected and unknown types are not labelled WebM', () => { for (const [mime, ext] of [['audio/mp4', 'm4a'], ['audio/webm;codecs=opus', 'webm'], ['audio/aac', 'aac'], ['audio/ogg', 'ogg'], ['audio/x-wav', 'wav'], ['audio/mpeg', 'mp3'], ['', 'bin'], ['constructor', 'bin']])
    assert.equal(recordingDownloadName(mime), 'zang-recording.' + ext); });
test('all five ZIP CSV label sets exist', () => { assert.deepEqual(Object.keys(zip.ZIP_LABELS).sort(), locales); assert.match(zip.createTasksCsv([], 'de'), /Aufgabe.*Zuständig.*Frist.*Erledigt/); });
test('every local TS/TSX source parses and imports resolve; public source has no private billing dependency', () => {
    const files = [];
    function walk(dir) { for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = resolve(dir, e.name);
        if (e.isDirectory())
            walk(p);
        else if (/\.tsx?$/.test(p))
            files.push(p);
    } }
    walk(resolve(root, 'src'));
    for (const p of files) {
        const src = readFileSync(p, 'utf8'), ast = ts.createSourceFile(p, src, ts.ScriptTarget.Latest, true);
        assert.equal(ast.parseDiagnostics.length, 0, p);
        assert.doesNotMatch(src, /hs-billing|billing-copy|HS_BILLING_APP_KEY|hsBillingServerClient|RashaCore/i, p);
        for (const st of ast.statements) {
            if ((ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) {
                const name = st.moduleSpecifier.text;
                if (name.startsWith('.')) {
                    const f = resolve(dirname(p), name);
                    assert.ok([f, f + '.ts', f + '.tsx', f + '.js', f + '/index.ts', f + '/index.tsx'].some(existsSync), p + ' => ' + name);
                }
            }
        }
    }
});
test('recovery is isolated from app routes and tied to the current Auth recovery identity', () => {
    const app = source('src/App.tsx'), main = source('src/main.tsx'), auth = source('src/hooks/useAuth.ts');
    assert.ok(app.indexOf('=== PASSWORD_RESET_PATH || isPasswordRecovery') < app.indexOf('if (!isAuthenticated)'));
    assert.match(app, /<PasswordResetPage hasRecoverySession=\{isPasswordRecovery\}/);
    assert.match(main, /<AuthProvider>[\s\S]*<BrowserRouter>/);
    assert.match(auth, /event === 'PASSWORD_RECOVERY'/);
    assert.match(auth, /recoveryUserId === session\.user\.id/);
    assert.match(source('src/services/auth.ts'), /resetPasswordForEmail/);
    const gate = app.indexOf('if (!isAuthenticated)');
    assert.ok(gate > 0);
    assert.doesNotMatch(app.slice(0,gate), /path="\/billing/);
    for(const path of ['/billing','/billing/return']) {
      const route = app.indexOf('path="'+path+'"');
      assert.ok(route > app.indexOf('path="/auth" element={<Navigate') && route > gate);
    }
    const preview = source('src/pages/Billing.tsx');
    assert.match(preview, /functions\.invoke\('create-checkout'/);
    assert.match(preview, /pricingForLocale\(locale\)/);
    assert.match(source('src/pages/Landing.tsx'), /pricingForLocale\(locale\)/);
    assert.match(source('src/pages/Settings.tsx'), /pricingForLocale\(locale\)/);
    assert.match(preview, /if \(prices\.teamAnnual\)/);
    assert.doesNotMatch(preview, /' \/ ' \+ c\.(month|year)/);
});
test('offline content and task reads are scoped to the current session owner', () => { const hook = source('src/hooks/useOffline.ts'), svc = source('src/services/meetings.ts'); assert.doesNotMatch(hook, /localStorage\.(getItem|setItem)|DEMO_MEETINGS/); assert.match(hook, /data\.generation === generation \? data\.rows : \[\]/); assert.match(hook, /active\.current\.generation !== generation/); assert.match(svc, /\.eq\('user_id', userId\)/); assert.match(svc, /\.eq\('id', taskId\)\.eq\('user_id', userId\)/); assert.match(source('src/App.tsx'), /<RecordPage key=\{user\?\.id\}/); });
test('export service checks server owner, readiness, exact task count and identity before download', () => { const svc = source('src/services/meetingExport.ts'); assert.match(svc, /\.eq\('id', meetingId\)\.eq\('user_id', user\.id\)/); assert.match(svc, /\.eq\('meeting_id', meetingId\)\.eq\('user_id', user\.id\)/); assert.match(svc, /count !== tasks\.length/); assert.match(svc, /current\?\.id !== owner/); assert.match(source('src/pages/MeetingDetail.tsx'), /downloadMeetingZip\(meeting\.id, locale\)/); });
// Mocked Supabase client: no network, real credentials or database calls.
function aiHarness({ initial = 'a', current = 'a', code, ambiguous = false } = {}) { const calls = []; let gets = 0; const auth = { getUser: async () => ({ data: { user: { id: gets++ === 0 ? initial : current } }, error: null }) }; const upload = async (path, blob, options) => { calls.push(['upload', path, options]); return { error: null }; }; const from = () => ({ insert: row => { calls.push(['insert', row]); return { select: () => ({ single: async () => ({ data: { id: 'm' }, error: null }) }) }; }, update: row => { calls.push(['update', row]); const q = { eq: (k, v) => { calls.push(['eq', k, v]); return q; } }; return q; } }); const supabase = { auth, storage: { from: () => ({ upload }) }, from, functions: { invoke: async (name, args) => { calls.push(['invoke', name, args]); if (ambiguous)
            return { error: new Error('offline') }; if (code)
            return { error: { context: new Response(JSON.stringify({ code, resetAt: '2027-01-01' })) } }; return { data: { meeting: { id: 'm', status: 'completed' }, tasks: [] }, error: null }; } } }; const mod = load('src/services/ai.ts', { '../lib/supabase': { supabase }, '../lib/mapMeeting': { mapMeeting: (m) => m } }, { Blob, Response, crypto }); return { ...mod, calls }; }
test('AI rejects a stale draft owner before uploading', async () => { const h = aiHarness({ initial: 'b' }); await assert.rejects(h.processRecording(new Blob(['x'], { type: 'audio/mp4' }), 'm', 'de', 'a'), /AUTH_REQUIRED/); assert.equal(h.calls.length, 0); });
test('AI preserves German, passes original MIME and invokes existing server gate exactly once', async () => { const h = aiHarness(); await h.processRecording(new Blob(['x'], { type: 'audio/mp4' }), 'm', 'de', 'a'); assert.match(h.calls[0][1], /^a\/.+\.m4a$/); assert.equal(h.calls[0][2].contentType, 'audio/mp4'); const invokes = h.calls.filter(c => c[0] === 'invoke'); assert.equal(invokes.length, 1); assert.equal(invokes[0][1], 'process-meeting'); assert.equal(invokes[0][2].body.language, 'de'); assert.equal(invokes[0][2].body.meetingId, 'm'); });
test('AI propagates server quota error/reset and scopes failure update', async () => { const h = aiHarness({ code: 'MONTHLY_AUDIO_LIMIT_REACHED' }); await assert.rejects(h.processRecording(new Blob(['x'], { type: 'audio/mp4' }), 'm', 'de', 'a'), e => e.name === 'UsageLimitError' && e.code === 'MONTHLY_AUDIO_LIMIT_REACHED' && e.resetAt === '2027-01-01'); assert.ok(h.calls.some(c => c[0] === 'eq' && c[1] === 'user_id' && c[2] === 'a')); });
test('ambiguous processing failure does not mark the server winner failed or retry', async () => { const h = aiHarness({ ambiguous: true }); await assert.rejects(h.processRecording(new Blob(['x'], { type: 'audio/mp4' }), 'm', 'de', 'a'), /PROCESS_FAILED/); assert.equal(h.calls.filter(c => c[0] === 'update').length, 0); assert.equal(h.calls.filter(c => c[0] === 'invoke').length, 1); });
test('retry invokes the existing meeting once without uploading or writing client-side rows', async () => {
    const h = aiHarness();
    await h.retryMeetingProcessing('m', 'a', 'de');
    assert.equal(h.calls.length, 1);
    const [operation, name, { body }] = h.calls[0];
    assert.equal(operation, 'invoke');
    assert.equal(name, 'process-meeting');
    assert.equal(JSON.stringify(body), JSON.stringify({ action: 'retry', meetingId: 'm', language: 'de' }));
});
test('retry rejects a changed owner and surfaces an existing admission or quota denial', async () => {
    const switched = aiHarness({ initial: 'b' });
    await assert.rejects(switched.retryMeetingProcessing('m', 'a', 'en'), /AUTH_REQUIRED/);
    assert.equal(switched.calls.length, 0);
    for (const code of ['MEETING_RETRY_UNAVAILABLE', 'MEETING_ALREADY_PROCESSED', 'MONTHLY_AUDIO_LIMIT_REACHED']) {
        const h = aiHarness({ code });
        await assert.rejects(h.retryMeetingProcessing('m', 'a', 'en'), error =>
            code === 'MONTHLY_AUDIO_LIMIT_REACHED'
                ? error.name === 'UsageLimitError' && error.code === code
                : error.message === 'MEETING_RETRY_UNAVAILABLE');
        assert.equal(h.calls.length, 1);
    }
});
function edgeRetryHarness({ status = 'failed', ownsMeeting = true, alreadyClaimed = false } = {}) {
    let handler;
    const calls = [];
    const meeting = { id: 'm', user_id: 'a', audio_path: 'a/saved.webm', status };
    const user = {
        auth: { getUser: async () => ({ data: { user: { id: 'a' } } }) },
        from(table) {
            assert.equal(table, 'meetings');
            const filters = {};
            const query = {
                eq(key, value) { filters[key] = value; return query; },
                async single() {
                    assert.deepEqual(filters, { id: 'm', user_id: 'a' });
                    return ownsMeeting ? { data: meeting } : { error: new Error('No visible meeting') };
                },
            };
            return { select: () => query };
        },
        storage: { from: () => ({
            async download(path) { calls.push(['download', path]); return { error: new Error('End of test') }; },
        }) },
    };
    const admin = {
        from(table) {
            assert.equal(table, 'meeting_processing_claims');
            calls.push(['claims']);
            const filters = {};
            const query = {
                eq(key, value) { filters[key] = value; return query; },
                async maybeSingle() {
                    assert.deepEqual(filters, { meeting_id: 'm', user_id: 'a' });
                    return { data: alreadyClaimed ? { meeting_id: 'm' } : null };
                },
            };
            return { select: () => query };
        },
    };
    load('supabase/functions/process-meeting/index.ts', {
        'https://deno.land/std@0.168.0/http/server.ts': { serve: fn => { handler = fn; } },
        'https://esm.sh/@supabase/supabase-js@2': { createClient: (_url, _key, options) => options ? user : admin },
        '../_shared/audio-duration.ts': {},
        '../_shared/usage-quota.js': {},
        '../_shared/cors.ts': { corsHeaders: () => ({}), isRejectedOrigin: () => false },
    }, {
        Deno: { env: { get: key => ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY', 'OPENAI_API_KEY'].includes(key) ? 'mock' : undefined } },
        Response, console: { error: () => {} },
    });
    return {
        calls,
        invoke: () => handler(new Request('https://test.invalid/functions/v1/process-meeting', {
            method: 'POST',
            headers: { Authorization: 'Bearer mock' },
            body: JSON.stringify({ action: 'retry', meetingId: 'm' }),
        })),
    };
}
test('Edge retry checks owner, failed status and previous claim before using saved audio', async () => {
    const foreign = edgeRetryHarness({ ownsMeeting: false });
    assert.equal((await foreign.invoke()).ok, false);
    assert.deepEqual(foreign.calls, []);
    const ready = edgeRetryHarness({ status: 'completed' });
    assert.equal((await ready.invoke()).status, 409);
    assert.deepEqual(ready.calls, []);
    const claimed = edgeRetryHarness({ alreadyClaimed: true });
    const response = await claimed.invoke();
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'MEETING_RETRY_UNAVAILABLE');
    assert.deepEqual(claimed.calls, [['claims']]);
    const eligible = edgeRetryHarness();
    await eligible.invoke();
    assert.deepEqual(eligible.calls, [['claims'], ['download', 'a/saved.webm']]);
});
test('unknown/empty audio and prototype-name MIME rejected before any upload', async () => { for (const b of [new Blob(['x']), new Blob(['x'], { type: 'constructor' }), new Blob([], { type: 'audio/mp4' })]) {
    const h = aiHarness();
    await assert.rejects(h.processRecording(b, 'm', 'de', 'a'));
    assert.equal(h.calls.length, 0);
} });
// A small synthetic hook and MediaRecorder harness exercises actual component callbacks.
// It is NOT React browser/iOS testing; timers, streams, upload, navigation are mocked.
function recorderHarness() { let cursor = 0, slots = [], queued = [], dirty = false, tree, stopCount = 0, recorders = [], aiCalls = 0; const props = { ownerId: 'a', onProcessed: async () => { } }; const react = { useState(initial) { const i = cursor++; if (!slots[i])
        slots[i] = { value: typeof initial === 'function' ? initial() : initial }; return [slots[i].value, next => { const v = typeof next === 'function' ? next(slots[i].value) : next; if (!Object.is(v, slots[i].value)) {
            slots[i].value = v;
            dirty = true;
        } }]; }, useRef(value) { const i = cursor++; return (slots[i] ??= { current: value }); }, useEffect(fn, deps) { const i = cursor++; const old = slots[i]; if (!old || !deps || !old.deps || deps.some((d, j) => !Object.is(d, old.deps[j]))) {
        queued.push(() => { old?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; });
    } } }; const jsx = (type, props) => ({ type, props: props ?? {} }); const stream = { getTracks: () => [{ stop: () => { stopCount++; } }] }; class MediaRecorderMock {
    static isTypeSupported(t) { return t === 'audio/mp4'; }
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/mp4'; recorders.push(this); }
    start() { this.state = 'recording'; }
    pause() { this.state = 'paused'; }
    resume() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/mp4' }) }); this.onstop?.(); }
} ; class UsageLimitError extends Error {
} ; const noop = async () => { }; const mod = load('src/pages/Record.tsx', { 'react': react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, 'react-router-dom': { useNavigate: () => () => { } }, 'lucide-react': { Mic: 'Mic', Square: 'Square', Pause: 'Pause', Play: 'Play' }, '../services/ai': { processRecording: async () => { aiCalls++; return { meeting: { id: 'm' } }; }, UsageLimitError }, '../services/haptics': { hapticLight: noop, hapticMedium: noop, hapticHeavy: noop, hapticSuccess: noop, hapticError: noop }, '../i18n/I18nProvider': { useI18n: () => ({ t: DICTS.de, locale: 'de' }) }, '../lib/recordingDraft': { recordingDownloadName } }, { Blob, MediaRecorder: MediaRecorderMock, navigator: { mediaDevices: { getUserMedia: async () => stream } }, window: { setInterval: () => 1, clearInterval: () => { }, addEventListener: () => { }, removeEventListener: () => { }, confirm: () => true }, URL: { createObjectURL: () => 'blob:local', revokeObjectURL: () => { } }, console: { error: () => { } } }); function render() { let n = 0; do {
    assert.ok(n++ < 15, 'render loop');
    dirty = false;
    cursor = 0;
    tree = mod.RecordPage(props);
    const tasks = queued;
    queued = [];
    for (const fn of tasks)
        fn();
} while (dirty); return tree; } function nodes(n) { if (!n || typeof n !== 'object')
    return []; if (Array.isArray(n))
    return n.flatMap(nodes); return [n, ...nodes(n.props?.children)]; } function find(pred) { const item = nodes(tree).find(pred); assert.ok(item, 'control missing'); return item.props; } return { render, find, unmount: () => { for (const slot of slots)
        slot.cleanup?.(); }, get stops() { return stopCount; }, get recorder() { return recorders.at(-1); }, get calls() { return aiCalls; } }; }
test('mock recorder start/pause/resume keeps microphone alive; explicit stop saves local draft, no automatic AI', async () => { const h = recorderHarness(); h.render(); const start = () => h.find(n => n.type === 'button' && n.props['aria-label'] === DICTS.de.record.startAria && n.props.className === 'record-btn'); assert.equal(start().disabled, true); h.find(n => n.type === 'input' && n.props.type === 'checkbox').onChange({ target: { checked: true } }); h.render(); await start().onClick(); h.render(); assert.equal(h.recorder.state, 'recording'); assert.equal(h.stops, 0); await h.find(n => n.type === 'button' && n.props['aria-label'] === DICTS.de.record.pause).onClick(); h.render(); assert.equal(h.recorder.state, 'paused'); assert.equal(h.stops, 0); await h.find(n => n.type === 'button' && n.props.className === 'btn btn-secondary' && n.props['aria-label'] === DICTS.de.record.startAria).onClick(); h.render(); assert.equal(h.recorder.state, 'recording'); assert.equal(h.stops, 0); h.find(n => n.type === 'button' && n.props['aria-label'] === DICTS.de.record.stopAria).onClick(); h.render(); assert.equal(h.stops, 1); assert.equal(h.calls, 0); assert.equal(h.find(n => n.type === 'a' && n.props.download).download, 'zang-recording.m4a'); assert.equal(h.find(n => n.type === 'button' && n.props.children === DICTS.de.record.process).disabled, true); h.unmount(); });
test('mock recorder unmount releases microphone and never starts AI', async () => { const h = recorderHarness(); h.render(); h.find(n => n.type === 'input' && n.props.type === 'checkbox').onChange({ target: { checked: true } }); h.render(); await h.find(n => n.type === 'button' && n.props.className === 'record-btn').onClick(); h.render(); h.unmount(); assert.equal(h.stops, 1); assert.equal(h.calls, 0); });
test('record consent, in-memory draft and repeat-send lock remain explicit in source', () => { const s = source('src/pages/Record.tsx'); assert.match(s, /!ownerId \|\| !recordConsent/); assert.match(s, /!ownerId \|\| !recordingBlob\?\.size \|\| !aiConsent \|\| busyRef\.current \|\| attemptedRef\.current/); assert.ok(s.indexOf('attemptedRef.current = true') < s.indexOf('await processRecording(')); assert.match(s, /if \(partial\.size\) setRecordingBlob\(partial\)/); assert.doesNotMatch(s, /localStorage\.|sessionStorage\./); });
// Behavioral mock of the existing saved-meeting export API. No real server or data.
function exportHarness({ wrongOwner = false, wrongTask = false, changed = false, wrongCount = false, switched = false, failed = false } = {}) {
    let reads = 0, authReads = 0, downloads = 0;
    const filters = [];
    const meeting = { id: 'meeting-a', user_id: wrongOwner ? 'b' : 'a', title: 'Synthetic meeting', status: failed ? 'failed' : 'completed', created_at: '2026-12-01', updated_at: '2026-12-02', transcript: 'Synthetic transcript', summary: 'Synthetic summary' };
    const tasks = [{ title: 'Synthetic task', assignee: null, due_date: null, completed: false, user_id: wrongTask ? 'b' : 'a', meeting_id: 'meeting-a' }];
    const supabase = { auth: { getUser: async () => ({ data: { user: { id: switched && authReads++ > 0 ? 'b' : 'a' } }, error: null }) }, from: table => { const q = { select: () => q, eq: (k, v) => { filters.push([table, k, v]); return q; }, single: async () => ({ data: { ...meeting, ...(changed && reads++ > 0 ? { updated_at: '2026-12-03' } : {}) }, error: null }), order: async () => ({ data: tasks, count: wrongCount ? 2 : 1, error: null }) }; return q; } };
    const anchor = { click: () => { downloads++; }, remove: () => { } };
    const mod = load('src/services/meetingExport.ts', { '../lib/supabase': { supabase }, '../lib/meetingZip': zip }, { navigator: { onLine: true }, Blob, URL: { createObjectURL: () => 'blob:synthetic', revokeObjectURL: () => { } }, document: { createElement: () => anchor, body: { appendChild: () => { } } }, window: { setTimeout: () => 0 } });
    return { mod, filters, get downloads() { return downloads; } };
}
test('ZIP export rejects a foreign meeting and foreign tasks before any download', async () => { for (const opts of [{ wrongOwner: true }, { wrongTask: true }]) {
    const h = exportHarness(opts);
    await assert.rejects(h.mod.downloadMeetingZip('meeting-a', 'de'), /EXPORT_FAILED/);
    assert.equal(h.downloads, 0);
} });
test('ZIP export refuses failed, incomplete, modified or switched-owner snapshots', async () => { for (const [opts, msg] of [[{ failed: true }, /MEETING_NOT_READY/], [{ wrongCount: true }, /EXPORT_INCOMPLETE/], [{ changed: true }, /EXPORT_CHANGED/], [{ switched: true }, /AUTH_REQUIRED/]]) {
    const h = exportHarness(opts);
    await assert.rejects(h.mod.downloadMeetingZip('meeting-a', 'de'), msg);
    assert.equal(h.downloads, 0);
} });
test('ZIP export of an owned completed synthetic meeting downloads once with owner predicates', async () => { const h = exportHarness(); await h.mod.downloadMeetingZip('meeting-a', 'de'); assert.equal(h.downloads, 1); assert.ok(h.filters.some(c => c[0] === 'meetings' && c[1] === 'user_id' && c[2] === 'a')); assert.ok(h.filters.some(c => c[0] === 'tasks' && c[1] === 'user_id' && c[2] === 'a')); });

test('registration notice offers password sign-in without revealing account existence', () => {
    const auth = source('src/pages/Auth.tsx');
    assert.match(auth, /setRegistrationPending\(!result.session\)/);
    assert.match(auth, /registrationPending && <button[^\n]+goToMode\('login'\)/);
    assert.match(auth, /disabled=\{loading \|\| resetRequested \|\| registrationPending\}/);
    for (const locale of locales) assert.ok(DICTS[locale].auth.confirmEmail);
});

test('unfinished legacy meeting titles follow the interface language', () => {
    const { displayMeetingTitle } = load('src/lib/meetingTitle.ts', { '../i18n/messages': { DICTS } });
    for (const locale of locales) {
        const fallback = DICTS[locale].meetings.newMeeting;
        assert.equal(displayMeetingTitle(DICTS.ru.meetings.newMeeting, 'failed', fallback), fallback);
        assert.equal(displayMeetingTitle('Saved customer meeting', 'failed', fallback), 'Saved customer meeting');
        assert.equal(displayMeetingTitle(DICTS.ru.meetings.newMeeting, 'ready', fallback), DICTS.ru.meetings.newMeeting);
    }
});

test('audio download reads the current owner’s path and uses a short-lived attachment URL', () => {
    const service = source('src/services/meetingExport.ts').split('export async function prepareMeetingAudioDownload')[1];
    assert.match(service, /user\?\.id !== expectedOwner/);
    assert.match(service, /\.eq\('id', meetingId\)\.eq\('user_id', user\.id\)/);
    assert.match(service, /path\.startsWith\(user\.id/);
    assert.match(service, /createSignedUrl\(path, 120, \{ download:/);
    assert.match(service, /current\?\.id !== user\.id/);
});
