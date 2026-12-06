// Blood bank login (/bank/login) and the two-step registration (/bank/registration).
const { test, expect } = require('@playwright/test');
const { fixtures, loginBank, watchDialogs, expectDialog } = require('../support/data');

// Fills step 1 of the registration; pass overrides to change one field
const fillStep1 = async (page, overrides = {}) => {
    const { newEmails, run } = fixtures();
    const v = {
        Blood_Bank_Name: `PW Registered Bank ${run}`, Hospital_Name: 'PW General Hospital', Category: 'Charitable',
        Person_Name: 'PW Manager', Email: newEmails.bank, password: 'Bank1234', re_password: 'Bank1234',
        Contact_No: '9876501234', Licence_No: `LIC-NEW-${run}`, License_Issue: '2024-04-01', License_Expiry: '2029-03-31',
        Website: 'https://example.invalid', No_Beds: '40', state: 'Madhya Pradesh', district: 'Indore',
        Address: '5 MG Road, Indore', Pincode: '452001',
        ...overrides
    };
    for (const [name, value] of Object.entries(v)) {
        const field = page.locator(`[name="${name}"]`);
        if (await field.evaluate((el) => el.tagName) === 'SELECT') await field.selectOption(value);
        else await field.fill(value);
    }
    return v;
};

const next = (page) => page.getByRole('button', { name: /Continue to Donation Info/ }).click();
const onStep2 = (page) => expect(page.getByText('Donor Type')).toBeVisible();

test.describe('Blood bank login page', () => {
    test('a wrong password is refused', async ({ page }) => {
        await loginBank(page, { ...fixtures().bank, password: 'Wrong1234' });
        await expect(page.locator('.bank-login-error')).toHaveText('Invalid credentials');
        await expect(page).toHaveURL('/bank/login');
    });

    test('a bank waiting for admin approval cannot log in yet', async ({ page }) => {
        await loginBank(page, fixtures().bankPending);
        await expect(page.locator('.bank-login-error')).toContainText('waiting for admin approval');
    });

    test('empty fields are not sent', async ({ page }) => {
        await page.goto('/bank/login');
        await page.getByRole('button', { name: 'Login' }).click();
        expect(await page.getByPlaceholder('Enter your registered email').evaluate((el) => el.checkValidity())).toBe(false);
    });

    test('an accepted bank logs in to its dashboard', async ({ page }) => {
        const { bank } = fixtures();
        await loginBank(page, bank);
        await expect(page).toHaveURL('/bank/dashboard');
        await expect(page.locator('.bank-welcome')).toContainText(bank.name);
    });

    test('links lead to forgot password, registration and home', async ({ page }) => {
        for (const [name, url] of [['Forgot password?', '/forgot-password?type=bank'],
            ['Register Here For New Blood Bank', '/bank/registration'], ['Go To Home', '/']]) {
            await page.goto('/bank/login');
            await page.getByRole('link', { name }).click();
            await expect(page).toHaveURL(url);
        }
    });
});

test.describe('Blood bank registration page', () => {
    test('Next on an empty form points to the first missing field', async ({ page }) => {
        const dialogs = watchDialogs(page);
        await page.goto('/bank/registration');
        await next(page);
        const name = page.locator('[name="Blood_Bank_Name"]');
        expect(await name.evaluate((el) => el.validationMessage)).not.toBe('');
        await expect(name).toBeFocused();
        await expect(page.locator('[name="Pincode"]')).toBeVisible();
        expect(dialogs).toHaveLength(0);
    });

    test('the step 2 tab checks step 1 first', async ({ page }) => {
        await page.goto('/bank/registration');
        await page.getByRole('tab', { name: /Donation Information/ }).click();
        await expect(page.getByRole('tab', { name: /Bank Information/ })).toHaveAttribute('aria-selected', 'true');
    });

    test('a password with symbols is refused under the field, with no popup', async ({ page }) => {
        const dialogs = watchDialogs(page);
        await page.goto('/bank/registration');
        await fillStep1(page, { password: 'bank@123', re_password: 'bank@123' });
        await next(page);
        // The browser's own pattern check catches it first
        expect(await page.locator('[name="password"]').evaluate((el) => el.checkValidity())).toBe(false);
        expect(dialogs).toHaveLength(0);
    });

    test('a password without a number is refused under the field', async ({ page }) => {
        await page.goto('/bank/registration');
        await fillStep1(page, { password: 'abcdefgh', re_password: 'abcdefgh' });
        await next(page);
        await expect(page.locator('#bank-password-error')).toContainText('Password must be at least 8 characters');
        await expect(page.locator('[name="password"]')).toBeFocused();
    });

    test('passwords that do not match are refused under the field', async ({ page }) => {
        await page.goto('/bank/registration');
        await fillStep1(page, { re_password: 'Bank9999' });
        await next(page);
        await expect(page.locator('#bank-password-error')).toHaveText('Passwords do not match');
        await page.locator('[name="re_password"]').fill('Bank1234');
        await expect(page.locator('#bank-password-error')).toHaveCount(0);
    });

    test('an email that is already registered stops at step 1 with a login link', async ({ page }) => {
        await page.goto('/bank/registration');
        await fillStep1(page, { Email: fixtures().bank.email });
        await next(page);
        const error = page.locator('#bank-email-error');
        await expect(error).toContainText('already registered');
        await expect(page.locator('[name="Email"]')).toBeFocused();
        await error.getByRole('link', { name: 'Log in instead' }).click();
        await expect(page).toHaveURL('/bank/login');
    });

    test('step 1 values are kept when going back from step 2', async ({ page }) => {
        await page.goto('/bank/registration');
        const v = await fillStep1(page);
        await next(page);
        await onStep2(page);
        await page.getByRole('tab', { name: /Bank Information/ }).click();
        await expect(page.locator('[name="Blood_Bank_Name"]')).toHaveValue(v.Blood_Bank_Name);
        await expect(page.locator('[name="district"]')).toHaveValue('Indore');
        await expect(page.locator('[name="License_Issue"]')).toHaveValue('2024-04-01');
    });

    test('a complete registration is sent for admin approval', async ({ page }) => {
        const dialogs = watchDialogs(page);
        await page.goto('/bank/registration');
        const v = await fillStep1(page);
        await next(page);
        await onStep2(page);
        for (const value of ['Voluntary', 'Whole Blood', 'Plasma', 'Single (350/450ml)', 'HIV 1&2', 'Malaria']) {
            await page.locator(`input[type="checkbox"][value="${value}"]`).first().check();
        }
        await page.getByRole('button', { name: /Submit/ }).click();
        await expectDialog(dialogs, 'Bank registered successfully!');
        await expect(page).toHaveURL('/');

        // It cannot log in until an admin accepts it
        await loginBank(page, { email: v.Email, password: v.password });
        await expect(page.locator('.bank-login-error')).toContainText('waiting for admin approval');
    });
});
