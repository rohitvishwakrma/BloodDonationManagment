// Donor sign-up (/donor/signup) and login (/donor/login).
const { test, expect } = require('@playwright/test');
const { fixtures } = require('../support/data');

// Fills every sign-up field; pass overrides to change one
const fillSignup = async (page, overrides = {}) => {
    const { newEmails, run } = fixtures();
    const values = {
        name: 'PW New Donor', age: '28', aadhar: `7${run.slice(-11).padStart(11, '0')}`, father_name: 'PW Father',
        gender: 'female', bloodgroup: 'A+', email: newEmails.donor, phone: '9876543210',
        address: '12 Lake Road, Bhopal', pin: '462001', password: 'Donor1234', re_password: 'Donor1234',
        ...overrides
    };
    for (const name of ['name', 'age', 'aadhar', 'father_name', 'email', 'phone', 'address', 'pin', 'password', 're_password']) {
        await page.locator(`input[name="${name}"]`).fill(values[name]);
    }
    await page.locator('select[name="gender"]').selectOption(values.gender);
    await page.locator('select[name="bloodgroup"]').selectOption(values.bloodgroup);
    return values;
};

const fillCaptcha = async (page, wrong = false) => {
    const code = (await page.locator('.captcha-text').textContent()).trim();
    await page.getByPlaceholder('Enter captcha code').fill(wrong ? `${code.slice(0, 5)}#` : code);
};

const submit = (page) => page.getByRole('button', { name: 'Create Account' }).click();

test.describe('Donor sign-up page', () => {
    test('shows the form with a 6-character captcha', async ({ page }) => {
        await page.goto('/donor/signup');
        await expect(page.getByRole('heading', { name: 'Donor Registration' })).toBeVisible();
        await expect(page.locator('.captcha-text')).toHaveText(/^[A-Za-z0-9]{6}$/);
    });

    test('the refresh button makes a new captcha', async ({ page }) => {
        await page.goto('/donor/signup');
        const before = await page.locator('.captcha-text').textContent();
        // Random codes could repeat; try a few times
        let changed = false;
        for (let i = 0; i < 5 && !changed; i++) {
            await page.locator('.captcha-refresh').click();
            changed = (await page.locator('.captcha-text').textContent()) !== before;
        }
        expect(changed).toBe(true);
    });

    test('an empty form is not sent', async ({ page }) => {
        await page.goto('/donor/signup');
        await submit(page);
        expect(await page.locator('input[name="name"]').evaluate((el) => el.checkValidity())).toBe(false);
        await expect(page).toHaveURL('/donor/signup');
    });

    test('age under 18 or over 65 is refused', async ({ page }) => {
        await page.goto('/donor/signup');
        const age = page.locator('input[name="age"]');
        await age.fill('17');
        expect(await age.evaluate((el) => el.checkValidity())).toBe(false);
        await age.fill('66');
        expect(await age.evaluate((el) => el.checkValidity())).toBe(false);
        await age.fill('30');
        expect(await age.evaluate((el) => el.checkValidity())).toBe(true);
    });

    test('a wrong Aadhaar, mobile number or pincode is refused', async ({ page }) => {
        await page.goto('/donor/signup');
        for (const [name, bad] of [['aadhar', '123456789012'], ['phone', '5123456789'], ['pin', '012345']]) {
            await page.locator(`input[name="${name}"]`).fill(bad);
            expect(await page.locator(`input[name="${name}"]`).evaluate((el) => el.checkValidity()), name).toBe(false);
        }
    });

    test('a wrong captcha is refused and replaced', async ({ page }) => {
        await page.goto('/donor/signup');
        await fillSignup(page);
        await fillCaptcha(page, true);
        await submit(page);
        await expect(page.locator('.donor-signup-error')).toHaveText('Invalid Captcha');
        await expect(page.getByPlaceholder('Enter captcha code')).toHaveValue('');
        await expect(page.locator('.captcha-text')).toHaveText(/^[A-Za-z0-9]{6}$/);
        await expect(page).toHaveURL('/donor/signup');
    });

    test('a weak password is refused', async ({ page }) => {
        await page.goto('/donor/signup');
        await fillSignup(page, { password: 'abc@1234', re_password: 'abc@1234' });
        await fillCaptcha(page);
        await submit(page);
        await expect(page.locator('.donor-signup-error')).toContainText('Password must be at least 8 characters');
    });

    test('passwords that do not match are refused', async ({ page }) => {
        await page.goto('/donor/signup');
        await fillSignup(page, { re_password: 'Donor9999' });
        await fillCaptcha(page);
        await submit(page);
        await expect(page.locator('.donor-signup-error')).toHaveText('Passwords do not match');
    });

    test('an email that is already registered is refused', async ({ page }) => {
        const { donor } = fixtures();
        await page.goto('/donor/signup');
        await fillSignup(page, { email: donor.email });
        await fillCaptcha(page);
        await submit(page);
        await expect(page.locator('.donor-signup-error')).toContainText('Email already exists');
    });

    test('a complete form creates the account, which can then log in', async ({ page }) => {
        await page.goto('/donor/signup');
        const values = await fillSignup(page);
        await fillCaptcha(page);
        await submit(page);
        await expect(page).toHaveURL('/donor/login');

        await page.getByPlaceholder('Enter your email').fill(values.email);
        await page.getByPlaceholder('Enter your password').fill(values.password);
        await page.getByRole('button', { name: 'Login' }).click();
        await expect(page).toHaveURL('/donor/dashboard');
        await expect(page.getByRole('heading', { name: 'Welcome, PW New Donor' })).toBeVisible();
    });

    test('the login link opens the login page', async ({ page }) => {
        await page.goto('/donor/signup');
        await page.getByRole('link', { name: /Already have an account/ }).click();
        await expect(page).toHaveURL('/donor/login');
    });
});

test.describe('Donor login page', () => {
    test('a wrong password is refused', async ({ page }) => {
        const { donor } = fixtures();
        await page.goto('/donor/login');
        await page.getByPlaceholder('Enter your email').fill(donor.email);
        await page.getByPlaceholder('Enter your password').fill('Wrong1234');
        await page.getByRole('button', { name: 'Login' }).click();
        await expect(page.locator('.donor-login-error')).toHaveText('Invalid credentials');
        await expect(page).toHaveURL('/donor/login');
    });

    test('an unknown email is refused', async ({ page }) => {
        await page.goto('/donor/login');
        await page.getByPlaceholder('Enter your email').fill('nobody-pw@example.invalid');
        await page.getByPlaceholder('Enter your password').fill('Donor1234');
        await page.getByRole('button', { name: 'Login' }).click();
        await expect(page.locator('.donor-login-error')).toHaveText('Invalid credentials');
    });

    test('empty fields are not sent', async ({ page }) => {
        await page.goto('/donor/login');
        await page.getByRole('button', { name: 'Login' }).click();
        expect(await page.getByPlaceholder('Enter your email').evaluate((el) => el.checkValidity())).toBe(false);
        await expect(page.locator('.donor-login-error')).toHaveCount(0);
    });

    test('correct details open the dashboard', async ({ page }) => {
        const { donor } = fixtures();
        await page.goto('/donor/login');
        await page.getByPlaceholder('Enter your email').fill(donor.email);
        await page.getByPlaceholder('Enter your password').fill(donor.password);
        await page.getByRole('button', { name: 'Login' }).click();
        await expect(page).toHaveURL('/donor/dashboard');
        await expect(page.getByRole('heading', { name: `Welcome, ${donor.name}` })).toBeVisible();
        await expect(page.locator('.welcome-text')).toContainText(donor.name);
    });

    test('links lead to forgot password, sign-up and home', async ({ page }) => {
        await page.goto('/donor/login');
        await page.getByRole('link', { name: 'Forgot password?' }).click();
        await expect(page).toHaveURL('/forgot-password?type=donor');
        await page.goto('/donor/login');
        await page.getByRole('link', { name: 'Sign up here' }).click();
        await expect(page).toHaveURL('/donor/signup');
        await page.goto('/donor/login');
        await page.getByRole('link', { name: 'Back to Home' }).click();
        await expect(page).toHaveURL('/');
    });
});
