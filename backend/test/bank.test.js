// Bank dashboard actions: donations, profile, login email and phone number.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { db, start, client, createBank, createDonor, createAdmin, loginAs, SELF_CHECK_OK, SCREENING_OK } = require('./helpers');

before(start);

test("a bank can only approve and complete its own donations", async () => {
    const x = await createBank('bankX');
    const y = await createBank('bankY');
    const donor = await createDonor('giver');
    const other = await createDonor('other');
    await (await loginAs('donor', donor))('POST', '/api/donor/donation-request', { bank_id: y.id, self_check: SELF_CHECK_OK });
    const [[don]] = await db.query('SELECT id FROM donation WHERE bank_id = ? AND donor_id = ?', [y.id, donor.id]);

    const asX = await loginAs('bank', x);
    const asY = await loginAs('bank', y);
    assert.equal((await asX('POST', `/api/bank/donation/approve/${don.id}`, { donation_date: '2026-12-10', donation_time: '10:00' })).status, 404);
    assert.equal((await asX('POST', `/api/bank/donation/complete/${don.id}/${x.id}/${donor.id}`, { screening: SCREENING_OK })).status, 404);

    assert.equal((await asY('POST', `/api/bank/donation/approve/${don.id}`, { donation_date: '2026-12-10', donation_time: '10:00' })).status, 200);
    // URL ids are wrong on purpose: they must be ignored
    assert.equal((await asY('POST', `/api/bank/donation/complete/${don.id}/${x.id}/${other.id}`, { screening: SCREENING_OK })).status, 200);
    const [[hist]] = await db.query('SELECT bank_id, donor_id FROM donation_history WHERE donation_id = ?', [don.id]);
    assert.deepEqual({ ...hist }, { bank_id: y.id, donor_id: donor.id });
    const [[stock]] = await db.query("SELECT quantity FROM inventory WHERE bank_id = ? AND bloodgroup = 'O+'", [y.id]);
    assert.equal(stock.quantity, 1);

    assert.equal((await asY('POST', `/api/bank/donation/complete/${don.id}/${y.id}/${donor.id}`, { screening: SCREENING_OK })).status, 400, 'not twice');
});

test('a bank can only update its own profile', async () => {
    const mine = await createBank('mine');
    const theirs = await createBank('theirs');
    const s = await loginAs('bank', mine);
    const res = await s('PUT', `/api/bank/profile/${theirs.id}`, { Email: theirs.email, Blood_Bank_Name: 'HACKED' });
    assert.equal(res.status, 403);
});

test('a profile password change needs the current password', async () => {
    const bank = await createBank('prof-pw');
    const s = await loginAs('bank', bank);
    const body = { Email: bank.email, Blood_Bank_Name: 'E2E', password: 'Bank5678', re_password: 'Bank5678' };
    assert.equal((await s('PUT', `/api/bank/profile/${bank.id}`, body)).status, 400);
    assert.equal((await s('PUT', `/api/bank/profile/${bank.id}`, { ...body, current_password: 'wrong' })).status, 400);
    assert.equal((await s('PUT', `/api/bank/profile/${bank.id}`, { ...body, current_password: bank.password })).status, 200);
    await loginAs('bank', { email: bank.email, password: 'Bank5678' });
});

test('saving the profile keeps the phone number', async () => {
    const bank = await createBank('phone');
    const s = await loginAs('bank', bank);
    const { data } = await s('GET', '/api/bank/dashboard');
    const profile = data.data.bankdata;
    assert.equal(profile.Contact_No, '9876543210', 'phone sent as Contact_No');

    assert.equal((await s('PUT', `/api/bank/profile/${bank.id}`, { ...profile, Blood_Bank_Name: 'Renamed' })).status, 200);
    assert.equal((await s('PUT', `/api/bank/profile/${bank.id}`, { Email: bank.email, Blood_Bank_Name: 'Renamed' })).status, 200, 'page omits phone');
    const [[row]] = await db.query('SELECT Conatct_No, Blood_Bank_Name FROM bank WHERE bank_id = ?', [bank.id]);
    assert.equal(row.Conatct_No, '9876543210');
    assert.equal(row.Blood_Bank_Name, 'Renamed');

    const admin = await loginAs('admin', await createAdmin('viewer'));
    const listed = (await admin('GET', '/api/admin/dashboard')).data.data.banks.find((b) => b.bank_id === bank.id);
    assert.equal(listed.Contact_No, '9876543210', 'admin list shows phone');
});

test('changing the profile email changes the login email', async () => {
    const bank = await createBank('email');
    const other = await createBank('email-other');
    const s = await loginAs('bank', bank);
    const profile = (await s('GET', '/api/bank/dashboard')).data.data.bankdata;

    assert.equal((await s('PUT', `/api/bank/profile/${bank.id}`, { ...profile, Email: other.email })).status, 409);
    assert.equal((await s('PUT', `/api/bank/profile/${bank.id}`, { ...profile, Email: 'not-an-email' })).status, 400);
    assert.equal((await s('PUT', `/api/bank/profile/${bank.id}`, { ...profile, Email: '' })).status, 400);

    const newEmail = bank.email.replace('e2e-email-', 'e2e-email2-');
    const res = await s('PUT', `/api/bank/profile/${bank.id}`, { ...profile, Email: newEmail });
    assert.equal(res.status, 200);
    assert.equal(res.data.username, newEmail);
    assert.match(res.data.message, /log in with/);
    assert.equal((await s('GET', '/api/bank/dashboard')).status, 200, 'still logged in');

    assert.equal((await client()('POST', '/api/bank/login', { username: bank.email, password: bank.password })).status, 401);
    await loginAs('bank', { email: newEmail, password: bank.password });
});
