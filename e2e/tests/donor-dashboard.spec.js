// Donor dashboard (/donor/dashboard): overview, asking to donate, history, profile.
const { test, expect } = require('@playwright/test');
const { fixtures, loginDonor, watchDialogs, expectDialog } = require('../support/data');

const section = (page, name) => page.locator('.donor-sidebar li', { hasText: new RegExp(`^${name}$`) }).click();

const searchBhopal = async (page) => {
    const form = page.locator('.donor-search-form');
    await form.locator('select').nth(0).selectOption('Madhya Pradesh');
    await form.locator('select').nth(1).selectOption('Bhopal');
    // Wait for the results: until then the table shows every bank, and its rows change
    const results = page.waitForResponse((r) => r.url().includes('/api/donor/banks/search'));
    await page.getByRole('button', { name: 'Search Banks' }).click();
    await results;
    await expect(page.getByRole('button', { name: 'Search Banks' })).toBeEnabled();
};

const answerAll = async (dialog, answer) => {
    for (const row of await dialog.locator('.dialog-question').all()) {
        await row.getByLabel(answer).check();
    }
};

test.describe('Donor dashboard', () => {
    test('overview shows blood type, donations and that the donor can donate', async ({ page }) => {
        const { donor } = fixtures();
        await loginDonor(page, donor);
        const cards = page.locator('.donor-card');
        await expect(cards.filter({ hasText: 'Blood Type' })).toContainText('O+');
        await expect(cards.filter({ hasText: 'Total Donations' })).toContainText('0');
        await expect(cards.filter({ hasText: 'Next Donation' })).toContainText('You can donate now');
        await expect(page.getByText('No donation requests')).toBeVisible();
    });

    test('donation history is empty for a new donor', async ({ page }) => {
        await loginDonor(page, fixtures().donor);
        await section(page, 'Donation History');
        await expect(page.getByText('No donation history found')).toBeVisible();
    });

    test('district is disabled until a state is picked', async ({ page }) => {
        await loginDonor(page, fixtures().donor);
        await section(page, 'Donation Request');
        const district = page.locator('.donor-search-form select').nth(1);
        await expect(district).toBeDisabled();
        await page.locator('.donor-search-form select').nth(0).selectOption('Madhya Pradesh');
        await expect(district).toBeEnabled();
    });

    test('searching a district lists its banks', async ({ page }) => {
        const { donor, bank } = fixtures();
        await loginDonor(page, donor);
        await section(page, 'Donation Request');
        await searchBhopal(page);
        const row = page.locator('.donor-table tbody tr', { hasText: bank.name });
        await expect(row).toBeVisible();
        await expect(row).toContainText(bank.email);
        await expect(row.getByRole('button', { name: 'Donate Here' })).toBeEnabled();
    });

    test('the health questions must all be answered', async ({ page }) => {
        const { donor, bank } = fixtures();
        await loginDonor(page, donor);
        await section(page, 'Donation Request');
        await searchBhopal(page);
        await page.locator('.donor-table tbody tr', { hasText: bank.name }).getByRole('button', { name: 'Donate Here' }).click();
        const dialog = page.getByRole('dialog', { name: 'Before you donate' });
        await expect(dialog).toContainText(bank.name);
        await dialog.getByRole('button', { name: 'Send request' }).click();
        await expect(dialog.locator('.dialog-error')).toHaveText('Please answer every question');
    });

    test('answering Yes to a health question stops the request', async ({ page }) => {
        const { donor, bank } = fixtures();
        await loginDonor(page, donor);
        await section(page, 'Donation Request');
        await searchBhopal(page);
        await page.locator('.donor-table tbody tr', { hasText: bank.name }).getByRole('button', { name: 'Donate Here' }).click();
        const dialog = page.getByRole('dialog', { name: 'Before you donate' });
        await answerAll(dialog, 'No');
        await dialog.locator('.dialog-question').first().getByLabel('Yes').check();
        await dialog.getByRole('button', { name: 'Send request' }).click();
        await expect(dialog.locator('.dialog-error')).toContainText("You can't donate today");
    });

    test('the health questions close with Cancel and with Escape', async ({ page }) => {
        const { donor, bank } = fixtures();
        await loginDonor(page, donor);
        await section(page, 'Donation Request');
        await searchBhopal(page);
        const donate = page.locator('.donor-table tbody tr', { hasText: bank.name }).getByRole('button', { name: 'Donate Here' });
        await donate.click();
        await page.getByRole('button', { name: 'Cancel' }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await donate.click();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test('a request can be sent, is listed as pending, and can be dropped', async ({ page }) => {
        const { donor, bank } = fixtures();
        const dialogs = watchDialogs(page);
        await loginDonor(page, donor);
        await section(page, 'Donation Request');
        await searchBhopal(page);
        await page.locator('.donor-table tbody tr', { hasText: bank.name }).getByRole('button', { name: 'Donate Here' }).click();
        const dialog = page.getByRole('dialog', { name: 'Before you donate' });
        await answerAll(dialog, 'No');
        await dialog.getByRole('button', { name: 'Send request' }).click();
        await expectDialog(dialogs, 'Donation request sent successfully!');
        await expect(dialog).toHaveCount(0);

        await section(page, 'Dashboard');
        const row = page.locator('.donor-table tbody tr', { hasText: bank.name });
        await expect(row).toContainText('pending');

        await row.getByRole('button', { name: 'Drop Request' }).click();
        await expectDialog(dialogs, 'Are you sure you want to drop this request?');
        await expect(page.getByText('No donation requests')).toBeVisible();
    });

    test('a donor who gave blood recently has to wait', async ({ page }) => {
        const { donorRecent } = fixtures();
        await loginDonor(page, donorRecent);
        await expect(page.locator('.donor-card', { hasText: 'Next Donation' })).toContainText('From ');
        await section(page, 'Donation Request');
        await expect(page.locator('.donor-wait-note')).toContainText('You gave blood recently');
        await searchBhopal(page);
        const buttons = page.getByRole('button', { name: 'Donate Here' });
        await expect(buttons.first()).toBeDisabled();
    });

    test('profile changes are saved', async ({ page }) => {
        const { donorProfile } = fixtures();
        const dialogs = watchDialogs(page);
        await loginDonor(page, donorProfile);
        await section(page, 'Profile');
        const form = page.locator('.donor-profile-form').first();
        await expect(form.getByLabel('Email')).toHaveValue(donorProfile.email);
        await form.getByLabel('Name').fill('PW Donor Renamed');
        await form.getByLabel('Mobile').fill('9123456780');
        await form.getByLabel('Address').fill('New Colony, Bhopal');
        await form.getByRole('button', { name: 'Update Profile' }).click();
        await expectDialog(dialogs, 'Profile updated successfully');

        await page.reload();
        await expect(page.getByRole('heading', { name: 'Welcome, PW Donor Renamed' })).toBeVisible();
        await section(page, 'Profile');
        await expect(page.locator('.donor-profile-form').first().getByLabel('Address')).toHaveValue('New Colony, Bhopal');
    });

    test('urgent request alerts can be turned off and on', async ({ page }) => {
        const { donorProfile } = fixtures();
        const dialogs = watchDialogs(page);
        await loginDonor(page, donorProfile);
        await section(page, 'Profile');
        const alerts = page.locator('.donor-alerts-form');
        await expect(alerts.getByLabel('Pincode')).toHaveValue('462001');

        await alerts.getByLabel('Email me about urgent requests').uncheck();
        await alerts.getByRole('button', { name: 'Save Alerts' }).click();
        await expectDialog(dialogs, 'You will not get emails about urgent requests');

        await alerts.getByLabel('Email me about urgent requests').check();
        await alerts.getByRole('button', { name: 'Save Alerts' }).click();
        await expectDialog(dialogs, 'You will get emails about urgent requests');
    });

    test('a wrong alert pincode is refused by the form', async ({ page }) => {
        await loginDonor(page, fixtures().donorProfile);
        await section(page, 'Profile');
        const pin = page.locator('.donor-alerts-form').getByLabel('Pincode');
        await pin.fill('12');
        expect(await pin.evaluate((el) => el.checkValidity())).toBe(false);
    });

    test('logout ends the session', async ({ page }) => {
        await loginDonor(page, fixtures().donor);
        await page.getByRole('button', { name: 'Logout' }).click();
        await expect(page).toHaveURL('/');
        await expect(page.locator('.welcome-text')).toHaveCount(0);
        await page.goto('/donor/dashboard');
        await expect(page).toHaveURL('/');
    });
});
