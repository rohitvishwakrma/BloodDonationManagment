// "Forgot password" for donors and banks: the emailed link, its one use and
// its expiry, and answers that never reveal whether an account exists.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, mail, start, client, createBank, createDonor, loginAs } = require('./helpers');
const { setMailOverride } = require('../utils/mailer');

const outbox = [];
before(async () => {
    await start();
    setMailOverride((message) => { outbox.push(message); });
});
after(() => setMailOverride(null));

const tokenIn = (message) => message.text.match(/reset-password\?token=([0-9a-f]{64})/)[1];

// Asks for a reset link and returns the token from the email that was sent
const askForLink = async (type, email) => {
    const before = outbox.length;
    const res = await client()('POST', '/api/auth/forgot-password', { type, email });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    assert.equal(outbox.length, before + 1, 'one email sent');
    const message = outbox[outbox.length - 1];
    assert.equal(message.to.toLowerCase(), email.toLowerCase());
    return tokenIn(message);
};

test('a donor can reset a forgotten password with the emailed link, once', async () => {
    const donor = await createDonor('forgot');
    // Any capitals in the email are fine
    const token = await askForLink('donor', donor.email.toUpperCase());

    const check = await client()('GET', `/api/auth/reset-password/${token}`);
    assert.deepEqual(check.data, { success: true, type: 'donor' });

    const anon = client();
    const weak = await anon('POST', '/api/auth/reset-password', { token, password: 'short', re_password: 'short' });
    assert.equal(weak.status, 400, 'the password rule applies');
    const mismatch = await anon('POST', '/api/auth/reset-password', { token, password: 'NewPass123', re_password: 'NewPass124' });
    assert.equal(mismatch.status, 400);

    const done = await anon('POST', '/api/auth/reset-password', { token, password: 'NewPass123', re_password: 'NewPass123' });
    assert.equal(done.status, 200);
    await loginAs('donor', { email: donor.email, password: 'NewPass123' });
    const old = await client()('POST', '/api/donor/login', { username: donor.email, password: donor.password });
    assert.equal(old.status, 401, 'the old password no longer works');

    const again = await anon('POST', '/api/auth/reset-password', { token, password: 'Other1234', re_password: 'Other1234' });
    assert.equal(again.status, 400, 'a link works only once');
    assert.equal((await client()('GET', `/api/auth/reset-password/${token}`)).status, 400);
});

test('a bank can reset its password, which also clears a forced change', async () => {
    const bank = await createBank('forgotbank');
    await db.query('UPDATE bank_admin SET must_change_password = 1 WHERE username = ?', [bank.email]);
    const token = await askForLink('bank', bank.email);

    assert.equal((await client()('POST', '/api/auth/reset-password', { token, password: 'BankNew123', re_password: 'BankNew123' })).status, 200);
    await loginAs('bank', { email: bank.email, password: 'BankNew123' });
    const [[row]] = await db.query('SELECT must_change_password FROM bank_admin WHERE username = ?', [bank.email]);
    assert.equal(row.must_change_password, 0);
});

test('the answer is the same whether or not the account exists', async () => {
    const pendingBank = await createBank('forgotpending', { accepted: false });
    const donor = await createDonor('forgotkind');
    const sent = await client()('POST', '/api/auth/forgot-password', { type: 'donor', email: donor.email });

    const before = outbox.length;
    for (const [type, email] of [
        ['donor', mail('nobody')],
        ['bank', donor.email],            // a donor's email, asked as a bank
        ['bank', pendingBank.email]       // not accepted yet: can't log in anyway
    ]) {
        const res = await client()('POST', '/api/auth/forgot-password', { type, email });
        assert.equal(res.status, 200, `${type} ${email}`);
        assert.deepEqual(res.data, sent.data, 'same message');
    }
    assert.equal(outbox.length, before, 'but no email went out');

    assert.equal((await client()('POST', '/api/auth/forgot-password', { type: 'admin', email: donor.email })).status, 400);
    assert.equal((await client()('POST', '/api/auth/forgot-password', { type: 'donor', email: 'not-an-email' })).status, 400);
});

test('only the newest link works, and links expire', async () => {
    const donor = await createDonor('forgotold');
    const first = await askForLink('donor', donor.email);
    const second = await askForLink('donor', donor.email);
    const reset = (token) => client()('POST', '/api/auth/reset-password', { token, password: 'Newest123', re_password: 'Newest123' });

    assert.equal((await reset(first)).status, 400, 'replaced by the newer link');
    await db.query("UPDATE password_reset SET expires_at = NOW() - INTERVAL 1 MINUTE WHERE account_type = 'donor' AND account_id = ?", [donor.id]);
    assert.equal((await reset(second)).status, 400, 'expired');
    assert.equal((await reset('not-a-token')).status, 400);

    const [rows] = await db.query("SELECT token_hash FROM password_reset WHERE account_type = 'donor' AND account_id = ?", [donor.id]);
    assert.ok(rows.every((r) => r.token_hash !== first && r.token_hash !== second), 'tokens are stored only as hashes');
});

test('reset emails are limited per email address', async () => {
    const email = mail('forgotflood');
    const ask = () => client()('POST', '/api/auth/forgot-password', { type: 'donor', email });
    for (let i = 0; i < 3; i++) assert.equal((await ask()).status, 200);
    assert.equal((await ask()).status, 429);
});
