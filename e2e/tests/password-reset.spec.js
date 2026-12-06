// Forgot password (/forgot-password) and choosing a new one (/reset-password).
const { test, expect } = require('@playwright/test');
const { fixtures } = require('../support/data');

test.describe('Forgot password page', () => {
    test('is for donors by default', async ({ page }) => {
        await page.goto('/forgot-password');
        await expect(page.locator('.password-reset-type').getByRole('button', { name: 'Donor' })).toHaveClass(/active/);
        await expect(page.getByRole('link', { name: 'Back to donor login' })).toHaveAttribute('href', '/donor/login');
    });

    test('?type=bank picks blood bank', async ({ page }) => {
        await page.goto('/forgot-password?type=bank');
        await expect(page.locator('.password-reset-type').getByRole('button', { name: 'Blood bank' })).toHaveClass(/active/);
        await expect(page.getByRole('link', { name: 'Back to blood bank login' })).toHaveAttribute('href', '/bank/login');
    });

    test('switching the account type changes the back link', async ({ page }) => {
        await page.goto('/forgot-password');
        await page.locator('.password-reset-type').getByRole('button', { name: 'Blood bank' }).click();
        await expect(page.getByRole('link', { name: 'Back to blood bank login' })).toBeVisible();
        await page.locator('.password-reset-type').getByRole('button', { name: 'Donor' }).click();
        await expect(page.getByRole('link', { name: 'Back to donor login' })).toBeVisible();
    });

    test('an empty or invalid email is not sent', async ({ page }) => {
        await page.goto('/forgot-password');
        const email = page.getByPlaceholder('Enter your registered email');
        await page.getByRole('button', { name: 'Send reset link' }).click();
        expect(await email.evaluate((el) => el.checkValidity())).toBe(false);
        await email.fill('not-an-email');
        expect(await email.evaluate((el) => el.checkValidity())).toBe(false);
    });

    test('a registered donor email gets the confirmation', async ({ page }) => {
        await page.goto('/forgot-password');
        await page.getByPlaceholder('Enter your registered email').fill(fixtures().donor.email);
        await page.getByRole('button', { name: 'Send reset link' }).click();
        await expect(page.locator('.password-reset-success')).toBeVisible();
        await expect(page.locator('.password-reset-success')).toContainText('spam folder');
    });

    test('an unknown email gets the same answer, so accounts cannot be guessed', async ({ page }) => {
        await page.goto('/forgot-password?type=bank');
        await page.getByPlaceholder('Enter your registered email').fill('nobody-pw@example.invalid');
        await page.getByRole('button', { name: 'Send reset link' }).click();
        await expect(page.locator('.password-reset-success')).toBeVisible();
    });
});

test.describe('Reset password page', () => {
    test('a link without a valid token is refused', async ({ page }) => {
        await page.goto('/reset-password?token=not-a-real-token');
        await expect(page.locator('.bank-login-error')).toBeVisible();
        await page.getByRole('link', { name: 'Ask for a new link' }).click();
        await expect(page).toHaveURL('/forgot-password');
    });

    test('a link with no token at all is refused', async ({ page }) => {
        await page.goto('/reset-password');
        await expect(page.locator('.bank-login-error')).toBeVisible();
    });

    test('a weak or mismatched password is refused, a good one is saved, and the link then stops working', async ({ page }) => {
        const { donorReset, resetToken } = fixtures();
        await page.goto(`/reset-password?token=${resetToken}`);
        await expect(page.getByText('Choose a new password for your donor account.')).toBeVisible();

        const pass = page.locator('input[name="password"]');
        const again = page.locator('input[name="re_password"]');
        const save = page.getByRole('button', { name: 'Save new password' });

        await pass.fill('short1');
        await again.fill('short1');
        await save.click();
        await expect(page.locator('.bank-login-error')).toContainText('Password must be at least 8 characters');

        await pass.fill('Reset1234');
        await again.fill('Reset9999');
        await save.click();
        await expect(page.locator('.bank-login-error')).toHaveText('Passwords do not match');

        await again.fill('Reset1234');
        await save.click();
        await expect(page.locator('.password-reset-success')).toBeVisible();
        await page.getByRole('link', { name: 'Go to login' }).click();
        await expect(page).toHaveURL('/donor/login');

        // The new password works
        await page.getByPlaceholder('Enter your email').fill(donorReset.email);
        await page.getByPlaceholder('Enter your password').fill('Reset1234');
        await page.getByRole('button', { name: 'Login' }).click();
        await expect(page).toHaveURL('/donor/dashboard');

        // The link works only once
        await page.goto(`/reset-password?token=${resetToken}`);
        await expect(page.locator('.bank-login-error')).toBeVisible();
    });
});
