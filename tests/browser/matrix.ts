import { expect, type Page, test } from '@playwright/test';

const sizes = [
  [1024, 768],
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  [3840, 2160],
] as const;
export function matrix(
  product: 'Workspace' | 'Studio',
  start: (page: Page) => Promise<void>,
  interact: (page: Page) => Promise<void>,
) {
  if (process.env.MATRIX !== '1') return;
  for (const [width, height] of sizes) {
    if (product === 'Studio' && width === 1024) continue;
    for (const colorScheme of ['light', 'dark'] as const) {
      test.describe(
        product + ' ' + width + '×' + height + ' ' + colorScheme,
        () => {
          test.use({ viewport: { width, height }, colorScheme });
          test('release matrix', async ({ browser, page }) => {
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(error.name));
            const started = performance.now();
            await page.addInitScript(
              (scheme) => localStorage.setItem('theme', scheme),
              colorScheme,
            );
            await start(page);
            const root = page.locator('html');
            await expect(root).toHaveAttribute('data-theme', colorScheme);
            const theme = page.getByRole('button', {
              name:
                colorScheme === 'dark' ? 'Use light theme' : 'Use dark theme',
            });
            await theme.press('Enter');
            await expect(root).not.toHaveAttribute('data-theme', colorScheme);
            await page.keyboard.press('Enter');
            await expect(root).toHaveAttribute('data-theme', colorScheme);
            await page.keyboard.press('Tab');
            const summary = page
              .locator('summary')
              .filter({ hasText: 'Display' });
            await expect(summary).toBeFocused();
            await expect(summary).toHaveCSS('outline-style', 'solid');
            await page.keyboard.press('Enter');
            await page.keyboard.press('Tab');
            await expect(
              page.getByRole('combobox', { name: 'Temperature unit' }),
            ).toBeFocused();
            await page.keyboard.press('Tab');
            await expect(
              page.getByRole('combobox', { name: 'Reading time zone' }),
            ).toBeFocused();
            await summary.press('Enter');
            const ready = performance.now();
            await interact(page);
            const end = performance.now();
            expect(
              await page.evaluate(() => document.documentElement.scrollWidth),
            ).toBeLessThanOrEqual(width);
            expect(
              await page
                .locator('article')
                .evaluateAll(
                  (cards) =>
                    cards.filter((c) => c.scrollWidth > c.clientWidth + 1)
                      .length,
                ),
            ).toBe(0);
            expect(errors).toEqual([]);
            console.log(
              JSON.stringify({
                product,
                engine: browser.browserType().name(),
                version: browser.version(),
                width,
                height,
                colorScheme,
                setupMs: Math.round(ready - started),
                interactionMs: Math.round(end - ready),
              }),
            );
          });
        },
      );
    }
  }
}
