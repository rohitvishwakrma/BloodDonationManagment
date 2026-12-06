// Shared helpers: the seeded test data, dates, and logging in through the pages.
const fs = require('fs');
const path = require('path');

const FIXTURES_FILE = path.join(__dirname, '..', '.fixtures.json');

const pad = (n) => String(n).padStart(2, '0');
const addDays = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const today = () => addDays(0);

let cached;
const fixtures = () => {
    if (!cached) cached = JSON.parse(fs.readFileSync(FIXTURES_FILE, 'utf8'));
    return cached;
};

// Answers every confirm() with OK and keeps the text of each alert/confirm/prompt.
// messages.prompts holds the value each prompt() offered (e.g. a temporary password).
const watchDialogs = (page) => {
    const messages = [];
    messages.prompts = [];
    page.on('dialog', async (dialog) => {
        messages.push(dialog.message());
        if (dialog.type() === 'prompt') messages.prompts.push(dialog.defaultValue());
        await dialog.accept();
    });
    return messages;
};

// Waits until a dialog with this text has been shown
const expectDialog = async (messages, pattern, timeout = 7000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
        const found = messages.find((m) => (pattern instanceof RegExp ? pattern.test(m) : m.includes(pattern)));
        if (found) return found;
        await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`No dialog matching ${pattern}. Dialogs seen: ${JSON.stringify(messages)}`);
};

const loginDonor = async (page, account) => {
    await page.goto('/donor/login');
    await page.getByPlaceholder('Enter your email').fill(account.email);
    await page.getByPlaceholder('Enter your password').fill(account.password);
    await page.getByRole('button', { name: 'Login' }).click();
    await page.waitForURL('**/donor/dashboard');
};

const loginBank = async (page, account) => {
    await page.goto('/bank/login');
    await page.getByPlaceholder('Enter your registered email').fill(account.email);
    await page.getByPlaceholder('Enter your password').fill(account.password);
    await page.getByRole('button', { name: 'Login' }).click();
};

const loginAdmin = async (page, account) => {
    await page.goto('/admin/login');
    await page.getByPlaceholder('Enter your email or username').fill(account.email);
    await page.getByPlaceholder('Enter your password').fill(account.password);
    await page.getByRole('button', { name: 'Login' }).click();
    await page.waitForURL('**/admin/dashboard');
};

module.exports = {
    FIXTURES_FILE, fixtures, today, addDays, watchDialogs, expectDialog,
    loginDonor, loginBank, loginAdmin
};
