// Urgent Requests (/urgent): the public list and the "Request blood" form.
const { test, expect } = require('@playwright/test');
const { fixtures, addDays, loginDonor } = require('../support/data');

test.describe('Urgent requests list', () => {
    test('shows open requests without contact details to visitors', async ({ page }) => {
        const { requestOpen } = fixtures();
        await page.goto('/urgent');
        const card = page.locator('.urgent-card', { hasText: requestOpen.hospital });
        await expect(card).toBeVisible();
        await expect(card).toContainText('B+');
        await expect(card).toContainText('2 units needed by');
        await expect(card).toContainText(requestOpen.note);
        await expect(card.locator('.urgent-contact')).toHaveCount(0);
        await expect(page.getByRole('link', { name: 'Log in as a donor' })).toBeVisible();
    });

    test('pending and rejected requests are not shown', async ({ page }) => {
        const { requestToReject } = fixtures();
        await page.goto('/urgent');
        await expect(page.locator('.urgent-list')).toBeVisible();
        await expect(page.locator('.urgent-card', { hasText: requestToReject.hospital })).toHaveCount(0);
    });

    test('a logged-in donor sees who to contact', async ({ page }) => {
        const { donor, requestOpen } = fixtures();
        await loginDonor(page, donor);
        await page.goto('/urgent');
        const card = page.locator('.urgent-card', { hasText: requestOpen.hospital });
        await expect(card.locator('.urgent-contact')).toContainText('PW Relative');
        await expect(card.locator('.urgent-contact a')).toHaveAttribute('href', 'tel:9876500000');
        await expect(card).toContainText('patient: PW Patient open');
    });
});

test.describe('Request blood form', () => {
    test('opens and closes', async ({ page }) => {
        await page.goto('/urgent');
        await page.getByRole('button', { name: 'Request blood' }).click();
        await expect(page.getByRole('heading', { name: 'Request blood for a patient' })).toBeVisible();
        await page.getByRole('button', { name: 'Close' }).click();
        await expect(page.getByRole('heading', { name: 'Request blood for a patient' })).toHaveCount(0);
    });

    test('district can only be picked after the state', async ({ page }) => {
        await page.goto('/urgent');
        await page.getByRole('button', { name: 'Request blood' }).click();
        const district = page.locator('select[name="district"]');
        await expect(district).toBeDisabled();
        await page.getByLabel('State').selectOption('Madhya Pradesh');
        await expect(district).toBeEnabled();
        await expect(district.locator('option', { hasText: 'Bhopal' })).toHaveCount(1);
    });

    test('an empty form is not sent', async ({ page }) => {
        await page.goto('/urgent');
        await page.getByRole('button', { name: 'Request blood' }).click();
        await page.getByRole('button', { name: 'Send request' }).click();
        const valid = await page.locator('input[name="patient_name"]').evaluate((el) => el.checkValidity());
        expect(valid).toBe(false);
        await expect(page.locator('.urgent-done')).toHaveCount(0);
    });

    test('a wrong pincode or mobile number is refused by the form', async ({ page }) => {
        await page.goto('/urgent');
        await page.getByRole('button', { name: 'Request blood' }).click();
        await page.locator('input[name="pin"]').fill('012345');
        await page.locator('input[name="contact_phone"]').fill('1234567890');
        expect(await page.locator('input[name="pin"]').evaluate((el) => el.checkValidity())).toBe(false);
        expect(await page.locator('input[name="contact_phone"]').evaluate((el) => el.checkValidity())).toBe(false);
    });

    test('units must be between 1 and 10', async ({ page }) => {
        await page.goto('/urgent');
        await page.getByRole('button', { name: 'Request blood' }).click();
        const units = page.locator('input[name="units"]');
        await units.fill('11');
        expect(await units.evaluate((el) => el.checkValidity())).toBe(false);
        await units.fill('0');
        expect(await units.evaluate((el) => el.checkValidity())).toBe(false);
    });

    test('a filled form is sent for admin review', async ({ page }) => {
        const { newEmails, run } = fixtures();
        await page.goto('/urgent');
        await page.getByRole('button', { name: 'Request blood' }).click();
        await page.locator('input[name="patient_name"]').fill('PW New Patient');
        await page.locator('select[name="blood_group"]').selectOption('O+');
        await page.locator('input[name="units"]').fill('3');
        await page.locator('input[name="needed_by"]').fill(addDays(1));
        await page.locator('input[name="hospital"]').fill(`PW City Hospital ${run}`);
        await page.getByLabel('State').selectOption('Madhya Pradesh');
        await page.locator('select[name="district"]').selectOption('Bhopal');
        await page.locator('input[name="pin"]').fill('462001');
        await page.locator('input[name="contact_name"]').fill('PW Caller');
        await page.locator('input[name="contact_phone"]').fill('9876512345');
        await page.locator('input[name="contact_email"]').fill(newEmails.request);
        await page.locator('textarea[name="note"]').fill('Surgery tomorrow morning');
        await page.getByRole('button', { name: 'Send request' }).click();
        await expect(page.locator('.urgent-done')).toContainText('Request received');
        // Not shown publicly until an admin approves it
        await expect(page.locator('.urgent-card', { hasText: `PW City Hospital ${run}` })).toHaveCount(0);
    });
});
