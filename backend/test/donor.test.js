// Donors can only act as themselves, and password changes need the current password.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { db, start, client, createBank, createDonor, loginAs, SELF_CHECK_OK } = require('./helpers');

before(start);

test('signup enforces the password rule', async () => {
    const res = await client()('POST', '/api/donor/signup', {
        name: 'Weak', email: 'weak-donor@example.invalid', password: 'abc123', re_password: 'abc123'
    });
    assert.equal(res.status, 400);
});

test("a donor cannot change another donor's profile", async () => {
    const a = await createDonor('donorA');
    const b = await createDonor('donorB');
    const asA = await loginAs('donor', a);

    const res = await asA('PUT', `/api/donor/profile/${b.id}`, { name: 'HACKED', phone: '1', address: 'x', password: 'Hacked123', re_password: 'Hacked123' });
    assert.equal(res.status, 403);
    const [[row]] = await db.query('SELECT name FROM donor WHERE id = ?', [b.id]);
    assert.equal(row.name, 'E2E donorB');
    await loginAs('donor', b); // B's password still works
});

test('changing a donor password needs the current one', async () => {
    const d = await createDonor('pw');
    const s = await loginAs('donor', d);
    const base = { name: 'E2E pw', phone: '1', address: 'x', password: 'NewDonor12', re_password: 'NewDonor12' };

    assert.equal((await s('PUT', `/api/donor/profile/${d.id}`, base)).status, 400, 'missing current');
    assert.equal((await s('PUT', `/api/donor/profile/${d.id}`, { ...base, current_password: 'wrong' })).status, 400, 'wrong current');
    assert.equal((await s('PUT', `/api/donor/profile/${d.id}`, { ...base, password: 'weak', re_password: 'weak', current_password: d.password })).status, 400, 'weak new');
    assert.equal((await s('PUT', `/api/donor/profile/${d.id}`, { ...base, current_password: d.password })).status, 200);
    assert.equal((await s('PUT', `/api/donor/profile/${d.id}`, { name: 'E2E pw', phone: '2', address: 'y' })).status, 200, 'edit without password');
    await loginAs('donor', { email: d.email, password: 'NewDonor12' });
});

test('donation requests always belong to the logged-in donor', async () => {
    const bank = await createBank('donbank');
    const a = await createDonor('reqA');
    const b = await createDonor('reqB');
    const asA = await loginAs('donor', a);
    const asB = await loginAs('donor', b);

    assert.equal((await asA('POST', '/api/donor/donation-request', { bank_id: bank.id, donor_id: b.id, self_check: SELF_CHECK_OK })).status, 200);
    let [rows] = await db.query('SELECT donor_id FROM donation WHERE bank_id = ?', [bank.id]);
    assert.deepEqual(rows.map((r) => r.donor_id), [a.id], 'filed for A, not the B in the body');

    assert.equal((await asA('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check: SELF_CHECK_OK })).status, 400, 'already pending');

    await asB('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check: SELF_CHECK_OK });
    await asA('DELETE', `/api/donor/donation-request/${b.id}`);
    [rows] = await db.query('SELECT donor_id FROM donation WHERE bank_id = ?', [bank.id]);
    assert.deepEqual(rows.map((r) => r.donor_id), [b.id], "A's cancel only removed A's request");
});
