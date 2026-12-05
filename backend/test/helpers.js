// Shared setup for the API tests (npm test).
//
// The tests run the real app against the database in .env and create their own
// banks, donors and admins, all named e2e-<n>-<tag>@example.invalid, deleting
// them afterwards. They must never run against a live database.
require('dotenv').config();

const host = process.env.DB_HOST || process.env.MYSQLHOST || '';
if (process.env.ALLOW_TEST_DB !== '1' &&
    (process.env.NODE_ENV === 'production' || /railway|rlwy\.net/i.test(host))) {
    throw new Error(
        `Refusing to run tests against ${host || 'this database'}: they write test data. ` +
        'Use a local database, or set ALLOW_TEST_DB=1 if you are sure.');
}

// Route logging is noise here; set TEST_VERBOSE=1 to see it
if (process.env.TEST_VERBOSE !== '1') {
    console.log = () => {};
    console.error = () => {};
}

const { after } = require('node:test');
const app = require('../app');
const db = require('../config/db');
const { runMigrations } = require('../utils/migrate');
const { addAdmin } = require('../models/adminModel');
const { setMailOverride } = require('../utils/mailer');

const tag = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const mail = (name) => `e2e-${name}-${tag}@example.invalid`;

let server;
let base;

// Starts the app on a free port (once per test file)
const start = async () => {
    if (server) return base;
    // Never send real email from tests, even if .env has SMTP settings.
    // Tests that check email set their own catcher after this.
    setMailOverride(() => {});
    await runMigrations();
    server = await new Promise((resolve) => {
        const s = app.listen(0, () => resolve(s));
    });
    base = `http://127.0.0.1:${server.address().port}`;
    return base;
};

// A browser-like client that keeps its own login cookie
const client = () => {
    let cookie = '';
    return async (method, url, body) => {
        const res = await fetch(base + url, {
            method,
            redirect: 'manual',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie },
            body: body === undefined ? undefined : JSON.stringify(body)
        });
        const setCookie = res.headers.get('set-cookie');
        if (setCookie) cookie = setCookie.split(';')[0];
        let data = null;
        try { data = await res.json(); } catch { /* not JSON */ }
        return { status: res.status, data };
    };
};

// Registers a bank with its own password and accepts it (unless accepted: false)
const createBank = async (name, { password = 'Bank1234', accepted = true, phone = '9876543210' } = {}) => {
    const res = await client()('POST', '/api/bank/register', {
        Blood_Bank_Name: `E2E Bank ${name}`, Email: mail(name), Contact_No: phone,
        password, re_password: password
    });
    if (res.status !== 200) throw new Error(`createBank ${name}: ${res.status} ${JSON.stringify(res.data)}`);
    if (accepted) await db.query("UPDATE bank SET Action = 'accepted' WHERE bank_id = ?", [res.data.bankId]);
    return { id: res.data.bankId, email: mail(name), password };
};

// A valid sign-up form for a new donor. Each one gets its own Aadhaar number.
let aadharCount = 0;
const donorForm = (name, { password = 'Donor1234', gender = 'male', bloodgroup = 'O+', pin = '462001' } = {}) => ({
    name: `E2E ${name}`, age: 30, gender, bloodgroup, email: mail(name),
    aadhar: `9${(tag.slice(-8) + String(aadharCount++).padStart(3, '0')).slice(-11)}`,
    father_name: 'E2E Father', phone: '9999999999', address: 'Test address', pin,
    password, re_password: password
});

// Answers and readings that pass every health check
const SELF_CHECK_OK = { alcohol_24h: false, illness: false, antibiotics: false, tattoo_surgery_12m: false };
const SCREENING_OK = {
    weight_kg: 62, hemoglobin: 13.8, bp_systolic: 118, bp_diastolic: 78,
    pulse: 72, temperature_c: 36.8, no_alcohol: true, no_illness: true
};

const createDonor = async (name, options = {}) => {
    const form = donorForm(name, options);
    const { password } = form;
    const res = await client()('POST', '/api/donor/signup', form);
    if (res.status !== 200) throw new Error(`createDonor ${name}: ${res.status} ${JSON.stringify(res.data)}`);
    return { id: res.data.donorId, email: mail(name), password };
};

const createAdmin = async (name, { password = 'Admin1234' } = {}) => {
    const result = await addAdmin({ username: `e2e-${name}-${tag}`, email: mail(name), password, re_password: password });
    if (result.error) throw new Error(`createAdmin ${name}: ${result.error}`);
    return { username: result.username, email: result.email, password };
};

// Logs a fresh client in and returns it
const loginAs = async (kind, account) => {
    const c = client();
    const res = await c('POST', `/api/${kind}/login`, { username: account.username || account.email, password: account.password });
    if (res.status !== 200) throw new Error(`login ${kind} ${account.email}: ${res.status} ${JSON.stringify(res.data)}`);
    return c;
};

// Deletes everything this test file created, then stops the server
after(async () => {
    const like = `e2e-%-${tag}@example.invalid`;
    const [donors] = await db.query('SELECT id FROM donor WHERE email LIKE ?', [like]);
    const donorIds = donors.map((d) => d.id);
    const [bankAdmins] = await db.query('SELECT id FROM bank_admin WHERE username LIKE ?', [like]);
    if (donorIds.length) {
        await db.query("DELETE FROM password_reset WHERE account_type = 'donor' AND account_id IN (?)", [donorIds]);
    }
    if (bankAdmins.length) {
        await db.query("DELETE FROM password_reset WHERE account_type = 'bank' AND account_id IN (?)", [bankAdmins.map((a) => a.id)]);
    }
    if (donorIds.length) {
        await db.query('DELETE FROM donation_history WHERE donor_id IN (?)', [donorIds]);
        await db.query('DELETE FROM donation WHERE donor_id IN (?)', [donorIds]);
        await db.query('DELETE FROM donor WHERE id IN (?)', [donorIds]);
    }
    await db.query('DELETE FROM blood_request WHERE contact_email LIKE ?', [like]);
    await db.query('DELETE FROM bank WHERE Email LIKE ?', [like]);
    await db.query('DELETE FROM bank_admin WHERE username LIKE ?', [like]);
    await db.query('DELETE FROM admin WHERE email LIKE ?', [like]);
    if (server) {
        server.closeAllConnections(); // fetch keeps connections open otherwise
        await new Promise((resolve) => server.close(resolve));
    }
    await app.locals.sessionStore.close(); // stops its cleanup timer; leaves the pool to us
    await db.pool.end();
});

module.exports = {
    db, tag, mail, start, client, createBank, createDonor, createAdmin, loginAs,
    donorForm, SELF_CHECK_OK, SCREENING_OK
};
