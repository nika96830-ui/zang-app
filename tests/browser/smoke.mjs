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

      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.hostname === 'placeholder.supabase.co' && url.pathname === '/auth/v1/token') {
          const headers = { 'access-control-allow-origin': origin };
          if (route.request().method() === 'OPTIONS') {
            return route.fulfill({
              status: 204,
              headers: {
                ...headers,
                'access-control-allow-methods': 'POST, OPTIONS',
                'access-control-allow-headers': route.request().headers()['access-control-request-headers'] ?? '',
              },
            });
          }
          if (route.request().method() === 'POST') {
            mockedSignIns += 1;
            return route.fulfill({
              status: 400,
              headers,
              json: { error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
            });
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

      await page.goto(`${origin}/terms`);
      await page.getByRole('heading', { name: 'Nutzungsbedingungen – ZANG' }).waitFor();
      await page.goto(`${origin}/billing`);
      for (const code of ['AZ', 'EN', 'TR', 'RU', 'DE']) {
        await page.getByRole('button', { name: code, exact: true }).click();
        const prices = await page.locator('.price-card').allTextContents();
        assert.equal(prices.length, 4);
        for (const price of ['10 €', '95 €', '32 €', '320 €', '5 €']) {
          assert.ok(prices.join(' ').includes(price), `missing ${price} in ${code}`);
        }
        assert.doesNotMatch(prices.join(' '), /AZN|₼/);
      }
      await page.goto(`${origin}/billing/return?paid=1`);
      await page.getByText('Die Rückkehr zur App bestätigt keine Zahlung.', { exact: false }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Kaufen' }).count(), 0);
      await page.goto(`${origin}/record`);
      await page.waitForURL(`${origin}/`);
      assert.deepEqual(pageErrors, []);
      console.log(`${engine.name()}: locale persistence, mocked Auth, legal page and guest route guard passed`);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
