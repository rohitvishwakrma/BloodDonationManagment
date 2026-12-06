// Admin login (/admin/login) and dashboard (/admin/dashboard): bank and camp
// applications, password resets, urgent requests, and adding admins.
const { test, expect } = require('@playwright/test');
const { fixtures, loginAdmin, loginBank, watchDialogs, expectDialog } = require('../support/data');

const tab = (page, name) => page.locator('.admin-nav-item', { hasText: name }).click();
const row = (page, text) => page.locator('.admin-table tbody tr', { hasText: text });

test.describe('Admin login page', () => {
    test('a wrong password is refused', async ({ page }) => {
        await page.goto('/admin/login');
        await page.getByPlaceholder('Enter your email or username').fill(fixtures().admin.email);
        await page.getByPlaceholder('Enter your password').fill('Wrong1234');
        await page.getByRole('button', { name: 'Login' }).click();
        await expect(page.locator('.admin-login-error')).toContainText('Invalid email or password');
    });

    test('empty fields are not sent', async ({ page }) => {
        await page.goto('/admin/login');
        await page.getByRole('button', { name: 'Login' }).click();
        expect(await page.getByPlaceholder('Enter your email or username').evaluate((el) => el.checkValidity())).toBe(false);
    });

    test('correct details open the dashboard', async ({ page }) => {
        await loginAdmin(page, fixtures().admin);
        await expect(page.getByRole('heading', { name: 'Admin Dashboard' })).toBeVisible();
    });

    test('the home link works', async ({ page }) => {
        await page.goto('/admin/login');
        await page.getByRole('link', { name: 'Return back to Home' }).click();
        await expect(page).toHaveURL('/');
    });
});

test.describe('Admin dashboard', () => {
    test.describe.configure({ mode: 'serial' });

    test('shows totals and every tab', async ({ page }) => {
        await loginAdmin(page, fixtures().admin);
        for (const title of ['Total Donors', 'Total Banks', 'Pending Banks', 'Total Camps']) {
            await expect(page.locator('.admin-stat-card', { hasText: title }).locator('p')).toHaveText(/^\d+$/);
        }
        for (const name of ['Blood Bank Applications', 'Accepted Banks', 'Camp Applications', 'Blood Requests', 'Add Admin']) {
            await expect(page.locator('.admin-nav-item', { hasText: name })).toBeVisible();
        }
    });

    test('pending bank applications are listed', async ({ page }) => {
        const { bankToAccept, bankToReject, bankPending } = fixtures();
        await loginAdmin(page, fixtures().admin);
        for (const bank of [bankToAccept, bankToReject, bankPending]) {
            await expect(row(page, bank.name)).toContainText(bank.email);
        }
    });

    test('accepting a bank moves it to Accepted Banks, and it can then log in', async ({ page, browser }) => {
        const { bankToAccept } = fixtures();
        const dialogs = watchDialogs(page);
        await loginAdmin(page, fixtures().admin);
        await row(page, bankToAccept.name).getByRole('button', { name: 'Accept' }).click();
        await expectDialog(dialogs, 'Are you sure you want to accept this blood bank?');
        await expect(row(page, bankToAccept.name)).toHaveCount(0);
        await tab(page, 'Accepted Banks');
        await expect(row(page, bankToAccept.name)).toBeVisible();

        const bankPage = await (await browser.newContext()).newPage();
        await loginBank(bankPage, bankToAccept);
        await expect(bankPage).toHaveURL('/bank/dashboard');
        await bankPage.context().close();
    });

    test('rejecting a bank removes it from the applications, and it cannot log in', async ({ page, browser }) => {
        const { bankToReject } = fixtures();
        const dialogs = watchDialogs(page);
        await loginAdmin(page, fixtures().admin);
        await row(page, bankToReject.name).getByRole('button', { name: 'Reject' }).click();
        await expectDialog(dialogs, 'Are you sure you want to reject this blood bank?');
        await expect(row(page, bankToReject.name)).toHaveCount(0);

        const bankPage = await (await browser.newContext()).newPage();
        await loginBank(bankPage, bankToReject);
        await expect(bankPage.locator('.bank-login-error')).toContainText('rejected');
        await bankPage.context().close();
    });

    test('resetting a bank password gives a one-time password that forces a new one', async ({ page, browser }) => {
        const { bankReset } = fixtures();
        const dialogs = watchDialogs(page);
        await loginAdmin(page, fixtures().admin);
        await tab(page, 'Accepted Banks');
        await row(page, bankReset.name).getByRole('button', { name: 'Reset Password' }).click();
        await expectDialog(dialogs, `Reset the password for ${bankReset.name}?`);
        await expectDialog(dialogs, `Password reset for ${bankReset.name}.`);
        const tempPassword = dialogs.prompts[0];
        expect(tempPassword).toMatch(/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]{8,}$/);

        const bankPage = await (await browser.newContext()).newPage();
        const bankDialogs = watchDialogs(bankPage);
        // The old password no longer works
        await loginBank(bankPage, bankReset);
        await expect(bankPage.locator('.bank-login-error')).toHaveText('Invalid credentials');

        // The temporary one leads straight to choosing a new password
        await loginBank(bankPage, { ...bankReset, password: tempPassword });
        await expect(bankPage).toHaveURL('/bank/change-password');
        await expect(bankPage.getByText('Your password was reset by the admin')).toBeVisible();
        // The dashboard stays closed until then
        await bankPage.goto('/bank/dashboard');
        await expect(bankPage).toHaveURL('/bank/change-password');

        // "Log out" on this page goes to the bank login
        await bankPage.getByRole('link', { name: 'Log out' }).click();
        await expect(bankPage).toHaveURL('/bank/login');
        await loginBank(bankPage, { ...bankReset, password: tempPassword });
        await expect(bankPage).toHaveURL('/bank/change-password');

        const current = bankPage.locator('input[name="current_password"]');
        const pass = bankPage.locator('input[name="password"]');
        const again = bankPage.locator('input[name="re_password"]');
        const save = bankPage.getByRole('button', { name: 'Save new password' });

        await current.fill(tempPassword);
        await pass.fill(tempPassword);
        await again.fill(tempPassword);
        await save.click();
        await expect(bankPage.locator('.bank-login-error')).toHaveText('New password must be different from the current one');

        await pass.fill('Fresh1234');
        await again.fill('Fresh9999');
        await save.click();
        await expect(bankPage.locator('.bank-login-error')).toHaveText('Passwords do not match');

        await current.fill('Wrong1234');
        await again.fill('Fresh1234');
        await save.click();
        await expect(bankPage.locator('.bank-login-error')).toBeVisible();
        await expect(bankPage).toHaveURL('/bank/change-password');

        await current.fill(tempPassword);
        await save.click();
        await expectDialog(bankDialogs, 'Password changed.');
        await expect(bankPage).toHaveURL('/bank/dashboard');
        await bankPage.context().close();

        // And the new password works from now on
        const again2 = await (await browser.newContext()).newPage();
        await loginBank(again2, { ...bankReset, password: 'Fresh1234' });
        await expect(again2).toHaveURL('/bank/dashboard');
        await again2.context().close();
    });

    test('camp applications can be accepted and rejected', async ({ page, browser }) => {
        const { campToAccept, campToReject } = fixtures();
        const dialogs = watchDialogs(page);
        await loginAdmin(page, fixtures().admin);
        await tab(page, 'Camp Applications');
        await expect(row(page, campToAccept.name)).toBeVisible();

        await row(page, campToAccept.name).getByRole('button', { name: 'Accept' }).click();
        await expectDialog(dialogs, 'Are you sure you want to accept this camp?');
        await expect(row(page, campToAccept.name)).toHaveCount(0);

        await row(page, campToReject.name).getByRole('button', { name: 'Reject' }).click();
        await expectDialog(dialogs, 'Are you sure you want to reject this camp?');
        await expect(row(page, campToReject.name)).toHaveCount(0);

        // The accepted camp now shows up in the public camp search
        const visitor = await (await browser.newContext()).newPage();
        await visitor.goto('/camp/search');
        const form = visitor.locator('.camp-search-form-row');
        await form.locator('select').nth(0).selectOption('Madhya Pradesh');
        await form.locator('select').nth(1).selectOption('Bhopal');
        await form.locator('input[type="date"]').fill(campToAccept.date);
        await visitor.getByRole('button', { name: 'Search' }).click();
        await expect(visitor.locator('tr', { hasText: campToAccept.name })).toBeVisible();
        await expect(visitor.locator('tr', { hasText: campToReject.name })).toHaveCount(0);
        await visitor.context().close();
    });

    test('urgent requests can be approved, rejected and closed', async ({ page, browser }) => {
        const { requestToApprove, requestToReject, requestToClose } = fixtures();
        const dialogs = watchDialogs(page);
        await loginAdmin(page, fixtures().admin);
        await tab(page, 'Blood Requests');

        await row(page, requestToApprove.hospital).getByRole('button', { name: 'Approve' }).click();
        await expectDialog(dialogs, 'Approve this request for A+ blood?');
        await expectDialog(dialogs, /Request approved\. \d+ matching donor/);
        await expect(row(page, requestToApprove.hospital)).toContainText('open');
        await expect(row(page, requestToApprove.hospital)).toContainText('donors emailed');

        await row(page, requestToReject.hospital).getByRole('button', { name: 'Reject' }).click();
        await expectDialog(dialogs, 'Reject this request?');
        await expect(row(page, requestToReject.hospital)).toContainText('rejected');
        await expect(row(page, requestToReject.hospital).getByRole('button')).toHaveCount(0);

        await row(page, requestToClose.hospital).getByRole('button', { name: 'Close' }).click();
        await expectDialog(dialogs, 'Close this request?');
        await expect(row(page, requestToClose.hospital)).toContainText('closed');

        // Public list: approved one shows, closed one does not
        const visitor = await (await browser.newContext()).newPage();
        await visitor.goto('/urgent');
        await expect(visitor.locator('.urgent-card', { hasText: requestToApprove.hospital })).toBeVisible();
        await expect(visitor.locator('.urgent-card', { hasText: requestToClose.hospital })).toHaveCount(0);
        await visitor.context().close();
    });

    test('adding an admin checks the password', async ({ page }) => {
        const { newEmails } = fixtures();
        await loginAdmin(page, fixtures().admin);
        await tab(page, 'Add Admin');
        await page.getByLabel('Username').fill(newEmails.adminUsername);
        await page.getByLabel('Email').fill(newEmails.admin);
        await page.locator('input[name="password"]').fill('admin@12');
        await page.getByLabel('Confirm password').fill('admin@12');
        await page.getByRole('button', { name: 'Add Admin' }).last().click();
        await expect(page.getByText('Password must be at least 8 characters')).toBeVisible();
    });

    test('a new admin can be added and can log in', async ({ page, browser }) => {
        const { newEmails } = fixtures();
        await loginAdmin(page, fixtures().admin);
        await tab(page, 'Add Admin');
        await page.getByLabel('Username').fill(newEmails.adminUsername);
        await page.getByLabel('Email').fill(newEmails.admin);
        await page.locator('input[name="password"]').fill('NewAdmin123');
        await page.getByLabel('Confirm password').fill('NewAdmin123');
        await page.getByRole('button', { name: 'Add Admin' }).last().click();
        await expect(page.getByText(`Admin "${newEmails.adminUsername}" added.`)).toBeVisible();
        await expect(page.getByLabel('Username')).toHaveValue('');

        const other = await (await browser.newContext()).newPage();
        await loginAdmin(other, { email: newEmails.admin, password: 'NewAdmin123' });
        await expect(other.getByRole('heading', { name: 'Admin Dashboard' })).toBeVisible();
        await other.context().close();
    });

    test('the same admin email cannot be added twice', async ({ page }) => {
        const { newEmails, run } = fixtures();
        await loginAdmin(page, fixtures().admin);
        await tab(page, 'Add Admin');
        await page.getByLabel('Username').fill(`pw-dup-${run}`);
        await page.getByLabel('Email').fill(newEmails.admin);
        await page.locator('input[name="password"]').fill('NewAdmin123');
        await page.getByLabel('Confirm password').fill('NewAdmin123');
        await page.getByRole('button', { name: 'Add Admin' }).last().click();
        await expect(page.locator('form div', { hasText: /already|exists|taken/i }).last()).toBeVisible();
    });

    test('log out returns to the admin login and closes the dashboard', async ({ page }) => {
        await loginAdmin(page, fixtures().admin);
        await page.getByRole('button', { name: 'Log Out' }).click();
        await expect(page).toHaveURL('/admin/login');
        await page.goto('/admin/dashboard');
        await expect(page).toHaveURL('/');
    });
});
