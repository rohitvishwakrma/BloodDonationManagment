// Blood bank dashboard (/bank/dashboard): overview, stock, donation requests,
// screening, and profile. Runs in order: each step builds on the one before.
const { test, expect } = require('@playwright/test');
const { fixtures, addDays, loginBank, watchDialogs, expectDialog } = require('../support/data');

test.describe.configure({ mode: 'serial' });

const section = (page, name) => page.locator('.bank-sidebar li', { hasText: name }).click();
const stat = (page, title) => page.locator('.bank-stat-card', { hasText: title }).locator('p');
const group = (page, name) => page.locator('.bank-stock-group', { has: page.locator('.bank-stock-name', { hasText: new RegExp(`^${name.replace('+', '\\+')}$`) }) });

const open = async (page) => {
    await loginBank(page, fixtures().bank);
    await expect(page).toHaveURL('/bank/dashboard');
};

test.describe('Blood bank dashboard', () => {
    test('overview shows the bank, its stock total and the donation counts', async ({ page }) => {
        const { bank } = fixtures();
        await open(page);
        await expect(page.locator('.bank-welcome h2')).toContainText(bank.name);
        await expect(page.locator('.bank-welcome p')).toContainText('main Street, Bhopal');
        await expect(stat(page, 'Total Blood Units')).toHaveText('9 units');
        await expect(stat(page, 'Upcoming Donations')).toHaveText('2');
        await expect(stat(page, 'Pending Requests')).toHaveText('1');
    });

    test('overview warns about low stock and units that expire soon', async ({ page }) => {
        await open(page);
        const alert = page.locator('.bank-stock-alert');
        await expect(alert).toContainText('Low stock:');
        await expect(alert).toContainText('2 units expire within 7 days');
        await alert.click();
        await expect(page.locator('.bank-stock h3', { hasText: 'Blood Stock' }).first()).toBeVisible();
    });

    test('blood inventory lists totals per group and each unit by expiry date', async ({ page }) => {
        await open(page);
        await section(page, 'Blood Inventory');
        await expect(page.locator('.bank-stock-group')).toHaveCount(8);
        await expect(group(page, 'A+').locator('.bank-stock-count')).toHaveText('2');
        await expect(group(page, 'AB-').locator('.bank-stock-count')).toHaveText('7');
        const units = page.locator('.bank-stock tbody tr', { has: page.getByRole('button', { name: 'Issued' }) });
        await expect(units).toHaveCount(2);
        await expect(units.first()).toContainText('2 days left');
        await expect(units.nth(1)).toContainText('3 days left');
    });

    test('a unit can be marked issued, and another discarded', async ({ page }) => {
        const dialogs = watchDialogs(page);
        await open(page);
        await section(page, 'Blood Inventory');
        const units = page.locator('.bank-stock tbody tr', { has: page.getByRole('button', { name: 'Issued' }) });

        await units.first().getByRole('button', { name: 'Issued' }).click();
        await expectDialog(dialogs, 'Mark this A+ unit as given to a patient?');
        await expect(units).toHaveCount(1);
        await expect(group(page, 'A+').locator('.bank-stock-count')).toHaveText('1');

        await units.first().getByRole('button', { name: 'Discard' }).click();
        await expectDialog(dialogs, 'Discard this A+ unit?');
        await expect(page.getByText('No units with an expiry date in stock')).toBeVisible();
        await expect(group(page, 'A+').locator('.bank-stock-count')).toHaveText('0');
    });

    test('older stock without dates can be removed one unit at a time', async ({ page }) => {
        const dialogs = watchDialogs(page);
        await open(page);
        await section(page, 'Blood Inventory');
        const row = page.locator('.bank-stock tbody tr', { hasText: 'AB-' }).filter({ has: page.getByRole('button', { name: 'Remove one' }) });
        await expect(row).toContainText('7');
        await row.getByRole('button', { name: 'Remove one' }).click();
        await expectDialog(dialogs, 'Remove one AB- unit from stock?');
        await expect(group(page, 'AB-').locator('.bank-stock-count')).toHaveText('6');
    });

    test('the low stock level can be changed', async ({ page }) => {
        const dialogs = watchDialogs(page);
        await open(page);
        await section(page, 'Blood Inventory');
        const level = page.locator('.bank-stock-level input');
        await expect(level).toHaveValue('3');
        await level.fill('5');
        await page.locator('.bank-stock-level').getByRole('button', { name: 'Save' }).click();
        await expect.poll(() => dialogs.length).toBeGreaterThan(0);
        await page.reload();
        await section(page, 'Blood Inventory');
        await expect(page.locator('.bank-stock-level input')).toHaveValue('5');
        // AB- has 6 units: at level 5 it is no longer low
        await expect(group(page, 'AB-')).not.toHaveClass(/low/);
    });

    test('approving a request needs a date and time', async ({ page }) => {
        const { donorPending } = fixtures();
        const dialogs = watchDialogs(page);
        await open(page);
        await section(page, 'Donation Request');
        const row = page.locator('.bank-table tbody tr', { hasText: donorPending.name });
        await expect(row).toContainText('B-');
        await row.getByRole('button', { name: 'Approve' }).click();
        await expectDialog(dialogs, 'Please select donation date and time');
        await expect(row).toBeVisible();
    });

    test('approving a request with a date and time moves it to Upcoming Donation', async ({ page }) => {
        const { donorPending } = fixtures();
        const dialogs = watchDialogs(page);
        await open(page);
        await section(page, 'Donation Request');
        const row = page.locator('.bank-table tbody tr', { hasText: donorPending.name });
        await row.locator('input[type="date"]').fill(addDays(1));
        await row.locator('input[type="time"]').fill('11:30');
        await row.getByRole('button', { name: 'Approve' }).click();
        await expectDialog(dialogs, 'Approve this donation?');
        await expect(page.getByText('No pending requests')).toBeVisible();

        await section(page, 'Upcoming Donation');
        await expect(page.locator('.bank-table tbody tr', { hasText: donorPending.name })).toBeVisible();
    });

    test('screening with a reading out of range does not complete the donation', async ({ page }) => {
        const { donorComplete } = fixtures();
        await open(page);
        await section(page, 'Upcoming Donation');
        await page.locator('.bank-table tbody tr', { hasText: donorComplete.name }).getByRole('button', { name: /Screen/ }).click();
        const dialog = page.getByRole('dialog', { name: 'Health screening' });
        await expect(dialog).toContainText(donorComplete.name);
        const readings = { 'Weight (kg)': '62', 'Haemoglobin (g/dL)': '11', 'Blood pressure, upper': '118',
            'Blood pressure, lower': '78', 'Pulse': '72', 'Temperature': '36.8' };
        for (const [label, value] of Object.entries(readings)) await dialog.getByLabel(label).fill(value);
        await dialog.getByLabel('Donor is not under the influence of alcohol').check();
        await dialog.getByLabel('Donor has no illness, infection or fever').check();
        await dialog.getByRole('button', { name: 'Complete donation' }).click();
        await expect(dialog.locator('.dialog-error')).toContainText('cannot donate today');
        await expect(dialog.locator('.dialog-error li')).toContainText(/aemoglobin/);
        // The failed checks are offered as the deferral reason
        await expect(dialog.getByLabel(/Reason, if the donor/)).not.toHaveValue('');
    });

    test('screening with good readings completes the donation and adds a unit to stock', async ({ page }) => {
        const { donorComplete } = fixtures();
        await open(page);
        await section(page, 'Upcoming Donation');
        await page.locator('.bank-table tbody tr', { hasText: donorComplete.name }).getByRole('button', { name: /Screen/ }).click();
        const dialog = page.getByRole('dialog', { name: 'Health screening' });
        const readings = { 'Weight (kg)': '62', 'Haemoglobin (g/dL)': '13.8', 'Blood pressure, upper': '118',
            'Blood pressure, lower': '78', 'Pulse': '72', 'Temperature': '36.8' };
        for (const [label, value] of Object.entries(readings)) await dialog.getByLabel(label).fill(value);
        await dialog.getByLabel('Donor is not under the influence of alcohol').check();
        await dialog.getByLabel('Donor has no illness, infection or fever').check();
        await dialog.getByRole('button', { name: 'Complete donation' }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page.locator('.bank-table tbody tr', { hasText: donorComplete.name })).toHaveCount(0);

        await section(page, 'Blood Inventory');
        await expect(group(page, 'AB+').locator('.bank-stock-count')).toHaveText('1');
    });

    test('deferring a donor needs a reason', async ({ page }) => {
        const { donorDefer } = fixtures();
        await open(page);
        await section(page, 'Upcoming Donation');
        await page.locator('.bank-table tbody tr', { hasText: donorDefer.name }).getByRole('button', { name: /Screen/ }).click();
        const dialog = page.getByRole('dialog', { name: 'Health screening' });
        await dialog.getByRole('button', { name: 'Defer donor' }).click();
        await expect(dialog.locator('.dialog-error')).toContainText('Please write why the donor is deferred');

        await dialog.getByLabel(/Reason, if the donor/).fill('Had a cold this week');
        await dialog.getByRole('button', { name: 'Defer donor' }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page.locator('.bank-table tbody tr', { hasText: donorDefer.name })).toHaveCount(0);
    });

    test('the deferred donor sees the reason on their dashboard', async ({ page }) => {
        const { donorDefer } = fixtures();
        await page.goto('/donor/login');
        await page.getByPlaceholder('Enter your email').fill(donorDefer.email);
        await page.getByPlaceholder('Enter your password').fill(donorDefer.password);
        await page.getByRole('button', { name: 'Login' }).click();
        const row = page.locator('.donor-table tbody tr', { hasText: fixtures().bank.name });
        await expect(row).toContainText('deferred');
        await expect(row.locator('.donor-deferral')).toHaveText('Had a cold this week');
    });

    test('profile changes are saved', async ({ page }) => {
        const { bankProfile } = fixtures();
        const dialogs = watchDialogs(page);
        await loginBank(page, bankProfile);
        await expect(page).toHaveURL('/bank/dashboard');
        await section(page, 'Profile');
        const form = page.locator('.bank-profile-form');
        await expect(form.getByLabel('Email')).toHaveValue(bankProfile.email);
        await form.getByLabel('Bank Name').fill(`PW Bank Renamed ${fixtures().run}`);
        await form.getByLabel('Address').fill('99 New Market, Bhopal');
        await form.getByRole('button', { name: 'Update Profile' }).click();
        await expect.poll(() => dialogs.length).toBeGreaterThan(0);
        await section(page, 'Dashboard');
        await expect(page.locator('.bank-welcome h2')).toContainText(`PW Bank Renamed ${fixtures().run}`);
        await expect(page.locator('.bank-welcome p')).toContainText('99 New Market, Bhopal');
    });

    test('logout ends the session', async ({ page }) => {
        await open(page);
        await page.getByRole('button', { name: 'Logout' }).click();
        await expect(page).toHaveURL('/');
        await page.goto('/bank/dashboard');
        await expect(page).toHaveURL('/');
    });
});
