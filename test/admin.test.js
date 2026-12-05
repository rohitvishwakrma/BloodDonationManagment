// Admin accounts: no public signup, only admins add admins, logout ends the
// session, and the old debug endpoint is gone.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { db, mail, tag, start, client, createAdmin, loginAs } = require('./helpers');

before(start);

const newAdmin = (name, password = 'Other1234') =>
    ({ username: `e2e-${name}-${tag}`, email: mail(name), password, re_password: password });

test('anyone not logged in as admin cannot create an admin', async () => {
    const body = newAdmin('intruder');
    assert.equal((await client()('POST', '/api/admin/signup', body)).status, 403);

    const bankOrDonor = await client();
    assert.equal((await bankOrDonor('POST', '/api/admin/signup', body)).status, 403);

    const [[row]] = await db.query('SELECT COUNT(*) AS n FROM admin WHERE username = ?', [body.username]);
    assert.equal(row.n, 0);
});

test('a logged-in admin can add an admin, with checks', async () => {
    const admin = await loginAs('admin', await createAdmin('boss'));

    assert.equal((await admin('POST', '/api/admin/signup', newAdmin('weak', 'abcdefgh'))).status, 400);
    assert.equal((await admin('POST', '/api/admin/signup', { ...newAdmin('bademail'), email: 'not-an-email' })).status, 400);
    assert.equal((await admin('POST', '/api/admin/signup', { ...newAdmin('nouser'), username: '' })).status, 400);

    const body = newAdmin('added');
    assert.equal((await admin('POST', '/api/admin/signup', body)).status, 200);
    assert.equal((await admin('POST', '/api/admin/signup', body)).status, 409, 'duplicate refused');

    await loginAs('admin', { username: body.email, password: body.password }); // log in by email
    await loginAs('admin', { username: body.username, password: body.password }); // or username
});

test('logout ends the admin session on the server', async () => {
    const admin = await loginAs('admin', await createAdmin('leaver'));
    assert.equal((await admin('GET', '/api/admin/dashboard')).status, 200);
    await admin('POST', '/api/logout');
    assert.notEqual((await admin('GET', '/api/admin/dashboard')).status, 200);
});

test('the old /admin/check-db endpoint no longer lists admins', async () => {
    const res = await client()('GET', '/api/admin/check-db');
    assert.ok(!res.data || !res.data.admins);
});

test('admin-only routes refuse other users', async () => {
    const anon = client();
    for (const [method, url] of [['GET', '/api/admin/dashboard'], ['POST', '/api/admin/acceptBloodBank/1'], ['POST', '/api/admin/resetBankPassword/1']]) {
        assert.notEqual((await anon(method, url)).status, 200, `${method} ${url}`);
    }
});
