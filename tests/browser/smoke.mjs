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
      let allowSignIn = false;

      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.hostname !== 'placeholder.supabase.co') return route.abort();
        const headers = { 'access-control-allow-origin': origin };
        const method = route.request().method();
        if (method === 'OPTIONS') {
          return route.fulfill({
            status: 204,
            headers: {
              ...headers,
              'access-control-allow-methods': 'GET, POST, OPTIONS',
              'access-control-allow-headers': route.request().headers()['access-control-request-headers'] ?? '',
            },
          });
        }
        if (url.pathname === '/auth/v1/token' && method === 'POST') {
          mockedSignIns += 1;
          if (allowSignIn) {
            return route.fulfill({
              headers,
              json: {
                access_token: 'mock-access-token',
                refresh_token: 'mock-refresh-token',
                token_type: 'bearer',
                expires_in: 3600,
                user: { id: randomUUID(), email: 'ci@example.invalid' },
              },
            });
          }
          return route.fulfill({
            status: 400,
            headers,
            json: { error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
          });
        }
        if (url.pathname === '/rest/v1/meetings' && method === 'GET') {
          return route.fulfill({ headers, json: [] });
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

      await page.goto(`${origin}/terms`);
      await page.getByRole('heading', { name: 'Nutzungsbedingungen – ZANG' }).waitFor();
      await page.goto(`${origin}/record`);
      await page.waitForURL(`${origin}/`);
      const bottomNav = page.locator('.bottom-nav');
      assert.equal(await bottomNav.count(), 0);

      const supportEmail = 'zang.support@phoyenix.com';
      const supportLink = page.locator('footer').getByRole('link', { name: `Kontakt: ${supportEmail}` });
      await supportLink.waitFor();
      assert.equal(await supportLink.getAttribute('href'), `mailto:${supportEmail}`);

      for (const locale of ['DE', 'EN']) {
        await page.getByRole('button', { name: locale, exact: true }).click();
        for (const route of ['/terms', '/privacy', '/refund']) {
          await page.goto(`${origin}${route}`);
          await page.getByText(supportEmail).first().waitFor();
        }
      }

      allowSignIn = true;
      await page.goto(`${origin}/auth`);
      await page.getByPlaceholder('Email', { exact: true }).fill('ci@example.invalid');
      await page.getByPlaceholder('Password', { exact: true }).fill(randomUUID());
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForURL(`${origin}/`);
      await page.getByRole('button', { name: 'Skip', exact: true }).click();
      await page.getByText('No meetings yet', { exact: true }).waitFor();
      await bottomNav.getByRole('link', { name: 'Record', exact: true }).click({ timeout: 5000 });
      await page.waitForURL(`${origin}/record`);
      await page.getByRole('heading', { name: 'New recording', exact: true }).waitFor();
      await bottomNav.getByRole('link', { name: 'Meetings', exact: true }).click();
      await page.waitForURL(`${origin}/`);
      await bottomNav.getByRole('link', { name: 'Record', exact: true }).waitFor();

      assert.deepEqual(pageErrors, []);
      console.log(`${engine.name()}: locale persistence, mocked Auth, support contact, legal pages, guest route guard and signed-in navigation passed`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
