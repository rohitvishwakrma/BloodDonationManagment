// Search Blood (/availability): blood stock at banks by district and group.
const { test, expect } = require('@playwright/test');
const { fixtures, watchDialogs, expectDialog } = require('../support/data');

const search = async (page, district, group) => {
    const selects = page.locator('.blood-availability-form-row select');
    await selects.nth(0).selectOption('Madhya Pradesh');
    await selects.nth(1).selectOption(district);
    await selects.nth(2).selectOption(group);
    await page.getByRole('button', { name: 'Search' }).click();
};

test.describe('Blood availability page', () => {
    test('starts empty and asks to search', async ({ page }) => {
        await page.goto('/availability');
        await expect(page.getByRole('heading', { name: 'Blood Stock Availability' })).toBeVisible();
        await expect(page.getByText('No data found. Please search.')).toBeVisible();
    });

    test('search needs state, district and blood group', async ({ page }) => {
        const dialogs = watchDialogs(page);
        await page.goto('/availability');
        await page.getByRole('button', { name: 'Search' }).click();
        const firstSelectValid = await page.locator('.blood-availability-form-row select').first().evaluate((el) => el.checkValidity());
        expect(firstSelectValid).toBe(false);
        expect(dialogs).toHaveLength(0);
    });

    test('finds a bank that has the blood group in stock', async ({ page }) => {
        const { bank } = fixtures();
        await page.goto('/availability');
        await search(page, 'Bhopal', 'AB-');
        const row = page.locator('.blood-availability-table tbody tr', { hasText: bank.name });
        await expect(row).toBeVisible();
        await expect(row).toContainText('AB-');
        await expect(row).toContainText(/\d+ units/);
    });

    test('a bank is not listed for a district it is not in', async ({ page }) => {
        const { bank } = fixtures();
        const dialogs = watchDialogs(page);
        await page.goto('/availability');
        await search(page, 'Indore', 'AB-');
        await expect(page.getByRole('button', { name: 'Search' })).toBeEnabled();
        await expect(page.locator('.blood-availability-table tbody tr', { hasText: bank.name })).toHaveCount(0);
        // With no stock anywhere, the page says so in a popup
        if (await page.locator('.blood-availability-table').count() === 0) {
            await expectDialog(dialogs, 'No blood stock available');
        }
    });
});
