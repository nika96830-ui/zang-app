import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium, webkit } from 'playwright';
import { preview } from 'vite';

const server = await preview({
  preview: { host: '127.0.0.1', port: 0 },
});
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      let mockedSignIns = 0;
      const recoveryRequests = [];
      const passwordUpdates = [];
      const recoveryUser = {
        id: randomUUID(), email: 'ci@example.invalid', aud: 'authenticated',
        role: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: {},
        created_at: '2026-01-01T00:00:00Z',
      };
      const password = randomUUID();

      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.hostname === 'placeholder.supabase.co') {
          const headers = { 'access-control-allow-origin': origin };
          if (route.request().method() === 'OPTIONS') {
            return route.fulfill({
              status: 204,
              headers: {
                ...headers,
              'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
                'access-control-allow-headers': route.request().headers()['access-control-request-headers'] ?? '',
              },
            });
          }
          if (url.pathname === '/auth/v1/token' && route.request().method() === 'POST') {
            mockedSignIns += 1;
            return route.fulfill({
              status: 400,
              headers,
              json: { error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
            });
          }
          if (url.pathname === '/auth/v1/recover' && route.request().method() === 'POST') {
            recoveryRequests.push({ email: route.request().postDataJSON().email, redirect: url.searchParams.get('redirect_to') });
            return route.fulfill({ status: 200, headers, json: {} });
          }
          if (url.pathname === '/auth/v1/user') {
            if (route.request().method() === 'PUT') passwordUpdates.push(route.request().postDataJSON().password === password);
            return route.fulfill({ status: 200, headers, json: recoveryUser });
          }
        }
        return route.abort();
      });

      await page.goto(`${origin}/auth`);
      const german = page.getByRole('button', { name: 'DE', exact: true });
      await german.click();
      await page.getByText('Melden Sie sich an', { exact: true }).waitFor();
      assert.equal(await german.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('html').getAttribute('lang'), 'de');

      await page.reload();
      await page.getByText('Melden Sie sich an', { exact: true }).waitFor();
      await page.getByPlaceholder('E-Mail').fill('ci@example.invalid');
      await page.getByPlaceholder('Passwort').fill(randomUUID());
      await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
      await page.getByText('Anmeldung fehlgeschlagen', { exact: true }).waitFor();
      assert.equal(mockedSignIns, 1);

      const forgotLabels = { AZ: 'Şifrəni unutmusunuz?', EN: 'Forgot your password?', TR: 'Şifrenizi mi unuttunuz?', RU: 'Забыли пароль?', DE: 'Passwort vergessen?' };
      for (const [locale, label] of Object.entries(forgotLabels)) {
        await page.getByRole('button', { name: locale, exact: true }).click();
        await page.getByRole('button', { name: label, exact: true }).waitFor();
      }
      await page.getByRole('button', { name: forgotLabels.DE, exact: true }).click();
      await page.getByRole('button', { name: 'Link senden' }).click();
      await page.getByRole('status').filter({ hasText: 'Falls es dieses Konto gibt' }).waitFor();
      assert.deepEqual(recoveryRequests, [{ email: 'ci@example.invalid', redirect: `${origin}/auth/reset-password` }]);
      assert.equal(mockedSignIns, 1);

      await page.goto(`${origin}/auth/reset-password#error_code=otp_expired`);
      await page.getByText('Dieser Link ist ungültig oder wurde bereits verwendet.').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Passwort speichern' }).count(), 0);

      await page.goto(`${origin}/terms`);
      await page.getByRole('heading', { name: 'Nutzungsbedingungen – ZANG' }).waitFor();
      await page.goto(`${origin}/record`);
      await page.waitForURL(`${origin}/`);

      // Fully synthetic SDK recovery callback, intercepted locally; no account or email is touched.
      const fragment = new URLSearchParams({
        type: 'recovery', access_token: 'ci-only', token_type: 'bearer',
        refresh_token: 'ci-only', expires_in: '3600',
      });
      await page.goto(`${origin}/auth/reset-password#${fragment}`);
      await page.getByLabel('Neues Passwort', { exact: true }).fill(password);
      const confirm = page.getByLabel('Neues Passwort wiederholen', { exact: true });
      await confirm.fill(randomUUID());
      const save = page.getByRole('button', { name: 'Passwort speichern' });
      await save.click();
      await page.getByRole('alert').filter({ hasText: 'Die Passwörter stimmen nicht überein.' }).waitFor();
      assert.deepEqual(passwordUpdates, []);
      await confirm.fill(password);
      await save.click();
      await page.getByText('Ihr Passwort wurde geändert.').waitFor();
      assert.deepEqual(passwordUpdates, [true]);
      assert.deepEqual(pageErrors, []);
      console.log(`${engine.name()}: sign-in, all five recovery labels, reset request, expired link, confirmation and password update passed with mocked Auth`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
