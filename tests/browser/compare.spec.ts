import { expect, test } from '@playwright/test';

for (const [i, name] of ['react', 'solid'].entries()) {
  test(name + ' traction journey', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('http://127.0.0.1:' + (45260 + i));
    const cards = page.locator('article');
    await expect(cards).toHaveCount(20);
    await expect(page.locator('canvas')).toHaveCount(20);
    await expect(page.locator('dd')).toHaveCount(100);
    const time = page.getByLabel('Event second');
    await time.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(time).toHaveValue('58');
    await page.getByText('Correction at 48 s').click();
    await expect(page.locator('article[data-time="48"]')).toHaveCount(20);
    await expect(cards.first()).toContainText('118.00000000000000001');
    await expect(cards.first()).toContainText('2 interpretations');
    await page.getByLabel('Window').selectOption('15');
    await expect(time).toHaveAttribute('min', '45');
    await page.getByLabel('Window').selectOption('60');
    await time.fill('40');
    await expect(cards.first()).toContainText('interrupted');
    await time.fill('50');
    await expect(cards.first()).toContainText('invalid');
    await page.getByLabel('Title for Motor 1').fill('Traction A');
    await page.getByLabel('Move Motor 1 later').press('Enter');
    await expect(cards.nth(1).locator('input')).toHaveValue('Traction A');
    await page.getByText('Save layout').click();
    await cards.nth(1).locator('input').fill('Changed');
    await page.getByLabel('Drag Motor 1').dragTo(cards.first());
    await expect(cards.first().locator('input')).toHaveValue('Changed');
    await page.getByText('Restore layout').click();
    await expect(cards.nth(1).locator('input')).toHaveValue('Traction A');
    await page.getByText('Light theme').click();
    await expect(page.locator('main')).toHaveClass('light');
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(1024);
    const vehicle = page.getByLabel('Vehicle');
    await vehicle.selectOption('LOC-418');
    await expect(cards).toHaveCount(18);
    await expect(page.locator('dd')).toHaveCount(90);
    await vehicle.selectOption('LOC-419');
    await expect(cards.first()).toContainText('unsupported');
    await vehicle.selectOption('LOC-422');
    await expect(page.getByText('Access denied')).toBeVisible();
    await expect(cards).toHaveCount(0);
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('Traction A');
    expect(errors).toEqual([]);
  });
}
