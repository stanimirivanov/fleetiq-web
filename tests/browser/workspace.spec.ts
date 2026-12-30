import { expect, test } from '@playwright/test';

const sizes = [
  [1024, 768],
  [1366, 768],
  [1920, 1080],
  [2560, 1440],
  [3840, 2160],
] as const;
for (const [width, height] of sizes) {
  test('workspace ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.route('**/auth/session', (r) => r.fulfill({ status: 401 }));
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Connect to FleetIQ',
    );
    await expect(page.getByText('Signed out', { exact: true })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('LOC-');
    const theme = page.getByRole('button', { name: 'Use dark theme' });
    await page.keyboard.press('Tab');
    await expect(theme).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(
      page.getByRole('button', { name: 'Use light theme' }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    if (process.env.CAPTURE)
      await page.screenshot({
        path: process.env.CAPTURE + '/' + width + '.png',
      });
  });
}
