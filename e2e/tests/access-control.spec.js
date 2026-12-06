// Private pages: only the right kind of logged-in user may open them.
const { test, expect } = require('@playwright/test');
const { fixtures, loginDonor } = require('../support/data');

test.describe('Access control', () => {
    for (const url of ['/donor/dashboard', '/bank/dashboard', '/bank/change-password', '/admin/dashboard']) {
        test(`a visitor who is not logged in is sent home from ${url}`, async ({ page }) => {
            await page.goto(url);
            await expect(page).toHaveURL('/');
        });
    }

    for (const url of ['/bank/dashboard', '/admin/dashboard']) {
        test(`a logged-in donor cannot open ${url}`, async ({ page }) => {
            await loginDonor(page, fixtures().donor);
            await page.goto(url);
            await expect(page).toHaveURL('/');
        });
    }

    test('a donor stays logged in after reloading the page', async ({ page }) => {
        const { donor } = fixtures();
        await loginDonor(page, donor);
        await page.reload();
        await expect(page).toHaveURL('/donor/dashboard');
        await expect(page.getByRole('heading', { name: `Welcome, ${donor.name}` })).toBeVisible();
    });
});
