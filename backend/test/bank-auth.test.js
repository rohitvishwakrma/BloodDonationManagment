// Bank registration, login, admin acceptance, password reset and the forced
// password change that follows it.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { db, start, client, createBank, createAdmin, loginAs } = require('./helpers');
const { resetBankPassword } = require('../models/bankAdminModel');

before(start);

test('registration enforces the password rule', async () => {
    const anon = client();
    for (const bad of ['abcdefgh', '12345678', 'abc1234', 'abc@1234']) {
        const res = await anon('POST', '/api/bank/register', { Blood_Bank_Name: 'x', Email: `weak-${bad}@example.invalid`, password: bad, re_password: bad });
        assert.equal(res.status, 400, `password ${bad} should be refused`);
    }
    const mismatch = await anon('POST', '/api/bank/register', { Blood_Bank_Name: 'x', Email: 'mm@example.invalid', password: 'Abc12345', re_password: 'Abc12346' });
    assert.equal(mismatch.status, 400);
});

test('a bank cannot register twice with the same email', async () => {
    const bank = await createBank('dup');
    const res = await client()('POST', '/api/bank/register', { Blood_Bank_Name: 'again', Email: bank.email, password: 'Bank1234', re_password: 'Bank1234' });
    assert.equal(res.status, 409);
});

test('check-email tells the form whether an email is already registered', async () => {
    const bank = await createBank('check');
    const anon = client();
    let res = await anon('POST', '/api/bank/check-email', { email: bank.email });
    assert.equal(res.status, 200);
    assert.equal(res.data.registered, true);

    res = await anon('POST', '/api/bank/check-email', { email: 'nobody-yet@example.invalid' });
    assert.equal(res.status, 200);
    assert.equal(res.data.registered, false);

    res = await anon('POST', '/api/bank/check-email', { email: '  ' });
    assert.equal(res.status, 400);
});

test('login waits for admin approval and refuses rejected banks', async () => {
    const pending = await createBank('pending', { accepted: false });
    let res = await client()('POST', '/api/bank/login', { username: pending.email, password: pending.password });
    assert.equal(res.status, 403);
    assert.match(res.data.message, /waiting for admin approval/);

    await db.query("UPDATE bank SET Action = 'rejected' WHERE bank_id = ?", [pending.id]);
    res = await client()('POST', '/api/bank/login', { username: pending.email, password: pending.password });
    assert.equal(res.status, 403);
    assert.match(res.data.message, /rejected/);
});

test('accepting a bank keeps its own password and returns no temporary one', async () => {
    const bank = await createBank('accept', { accepted: false });
    const admin = await loginAs('admin', await createAdmin('acceptor'));
    const res = await admin('POST', `/api/admin/acceptBloodBank/${bank.id}`);
    assert.equal(res.status, 200);
    assert.equal(res.data.tempPassword, undefined);
    await loginAs('bank', bank); // throws if the bank cannot log in
});

test('admin reset forces a new password before anything else', async () => {
    const bank = await createBank('reset');
    const admin = await loginAs('admin', await createAdmin('resetter'));

    const reset = await admin('POST', `/api/admin/resetBankPassword/${bank.id}`);
    assert.equal(reset.status, 200);
    const temp = reset.data.tempPassword;
    assert.match(temp, /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]{8,}$/);

    assert.equal((await client()('POST', '/api/bank/login', { username: bank.email, password: bank.password })).status, 401, 'old password stops working');

    const s = client();
    const login = await s('POST', '/api/bank/login', { username: bank.email, password: temp });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.must_change_password, 1);

    const blocked = await s('GET', '/api/bank/dashboard');
    assert.equal(blocked.status, 403);
    assert.equal(blocked.data.mustChangePassword, true);

    assert.equal((await s('POST', '/api/bank/change-password', { current_password: 'wrong', password: 'Second123', re_password: 'Second123' })).status, 400);
    assert.equal((await s('POST', '/api/bank/change-password', { current_password: temp, password: 'short1', re_password: 'short1' })).status, 400);
    assert.equal((await s('POST', '/api/bank/change-password', { current_password: temp, password: temp, re_password: temp })).status, 400);

    const changed = await s('POST', '/api/bank/change-password', { current_password: temp, password: 'Second123', re_password: 'Second123' });
    assert.equal(changed.status, 200);
    assert.equal(changed.data.user.must_change_password, 0);
    assert.equal('password' in changed.data.user, false, 'never send the password hash');

    assert.equal((await s('GET', '/api/bank/dashboard')).status, 200);
    await loginAs('bank', { email: bank.email, password: 'Second123' });
});

test('only accepted banks can be reset', async () => {
    const bank = await createBank('reset-pending', { accepted: false });
    const admin = await loginAs('admin', await createAdmin('resetter2'));
    assert.equal((await admin('POST', `/api/admin/resetBankPassword/${bank.id}`)).status, 400);
    assert.equal((await admin('POST', '/api/admin/resetBankPassword/999999999')).status, 404);
});

test('the reset model marks the bank as needing a new password', async () => {
    const bank = await createBank('reset-model');
    await resetBankPassword({ bank_id: bank.id, Email: bank.email });
    const [[row]] = await db.query('SELECT must_change_password AS m FROM bank_admin WHERE bank_id = ?', [bank.id]);
    assert.equal(row.m, 1);
});
