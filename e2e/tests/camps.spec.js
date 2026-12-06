// Camp search (/camp/search) and camp registration (/camp/registration).
const { test, expect } = require('@playwright/test');
const { fixtures, addDays, watchDialogs, expectDialog } = require('../support/data');

const searchCamps = async (page, district, date) => {
    const form = page.locator('.camp-search-form-row');
    await form.locator('select').nth(0).selectOption('Madhya Pradesh');
    await form.locator('select').nth(1).selectOption(district);
    await form.locator('input[type="date"]').fill(date);
    await page.getByRole('button', { name: 'Search' }).click();
};

test.describe('Camp search page', () => {
    test('starts with no records', async ({ page }) => {
        await page.goto('/camp/search');
        await expect(page.getByRole('heading', { name: /Blood Donation Camp Time Table/ })).toBeVisible();
        await expect(page.getByText('No Records Found')).toBeVisible();
    });

    test('search needs state, district and date', async ({ page }) => {
        await page.goto('/camp/search');
        await page.getByRole('button', { name: 'Search' }).click();
        const valid = await page.locator('.camp-search-form-row select').first().evaluate((el) => el.checkValidity());
        expect(valid).toBe(false);
    });

    test('dates before today cannot be picked', async ({ page }) => {
        await page.goto('/camp/search');
        await expect(page.locator('.camp-search-form-row input[type="date"]')).toHaveAttribute('min', /\d{4}-\d{2}-\d{2}/);
    });

    test('finds an accepted camp on its date', async ({ page }) => {
        const { campAccepted } = fixtures();
        await page.goto('/camp/search');
        await searchCamps(page, 'Bhopal', campAccepted.date);
        const row = page.locator('.camp-search-table tbody tr', { hasText: campAccepted.name });
        await expect(row).toBeVisible();
        await expect(row).toContainText('Charitable');
        await expect(row).toContainText('09:00:00 - 15:00:00');
    });

    test('a camp that is not accepted is not listed', async ({ page }) => {
        const { campAccepted, campToReject } = fixtures();
        await page.goto('/camp/search');
        await searchCamps(page, 'Bhopal', campAccepted.date);
        await expect(page.locator('.camp-search-table tbody tr', { hasText: campAccepted.name })).toBeVisible();
        await expect(page.locator('.camp-search-table tbody tr', { hasText: campToReject.name })).toHaveCount(0);
    });

    test('another district does not list the camp', async ({ page }) => {
        const { campAccepted } = fixtures();
        await page.goto('/camp/search');
        await searchCamps(page, 'Jabalpur', campAccepted.date);
        await expect(page.getByRole('button', { name: 'Search' })).toBeEnabled();
        await expect(page.locator('tr', { hasText: campAccepted.name })).toHaveCount(0);
    });
});

test.describe('Camp registration page', () => {
    test('an empty form is not sent', async ({ page }) => {
        const dialogs = watchDialogs(page);
        await page.goto('/camp/registration');
        await page.getByRole('button', { name: 'Submit Registration' }).click();
        const valid = await page.locator('select[name="Organization_Type"]').evaluate((el) => el.checkValidity());
        expect(valid).toBe(false);
        await expect(page).toHaveURL('/camp/registration');
        expect(dialogs).toHaveLength(0);
    });

    test('an invalid email is refused by the form', async ({ page }) => {
        await page.goto('/camp/registration');
        await page.locator('input[name="Organizer_Email_Id"]').fill('not-an-email');
        const valid = await page.locator('input[name="Organizer_Email_Id"]').evaluate((el) => el.checkValidity());
        expect(valid).toBe(false);
    });

    test('a filled form registers the camp and returns home', async ({ page }) => {
        const { newEmails, run } = fixtures();
        const dialogs = watchDialogs(page);
        await page.goto('/camp/registration');
        await page.locator('select[name="Organization_Type"]').selectOption('Private');
        await page.locator('input[name="Organization_Name"]').fill('PW Organisation');
        await page.locator('input[name="Camp_Name"]').fill(`PW New Camp ${run}`);
        await page.locator('input[name="Camp_Address"]').fill('Community Hall, Bhopal');
        await page.locator('input[name="Organizer_Name"]').fill('PW Organizer');
        await page.locator('input[name="Organizer_Mobile_No"]').fill('9876543210');
        await page.locator('input[name="Organizer_Email_Id"]').fill(newEmails.camp);
        await page.locator('input[name="Camp_Date"]').fill(addDays(10));
        await page.locator('select[name="State"]').selectOption('Madhya Pradesh');
        await page.locator('select[name="District"]').selectOption('Bhopal');
        await page.locator('input[name="Start_Time"]').fill('09:00');
        await page.locator('input[name="End_Time"]').fill('14:00');
        await page.getByRole('button', { name: 'Submit Registration' }).click();
        await expectDialog(dialogs, 'Camp registered successfully!');
        await expect(page).toHaveURL('/');
    });
});
