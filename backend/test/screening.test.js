// Donor sign-up checks, the donor's health questions, the bank's screening
// before a donation, deferring a donor, and the gap between donations.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const {
    db, start, client, createBank, createDonor, loginAs, donorForm, SELF_CHECK_OK, SCREENING_OK
} = require('./helpers');

before(start);

const daysFromToday = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Asks to donate at the bank, and the bank approves it. Returns the donation id.
const requestAndApprove = async (asDonor, asBank, bank, donor) => {
    const asked = await asDonor('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check: SELF_CHECK_OK });
    assert.equal(asked.status, 200, JSON.stringify(asked.data));
    const [[don]] = await db.query(
        "SELECT id FROM donation WHERE donor_id = ? AND status = 'pending'", [donor.id]);
    const approved = await asBank('POST', `/api/bank/donation/approve/${don.id}`, { donation_date: daysFromToday(1), donation_time: '10:00' });
    assert.equal(approved.status, 200);
    return don.id;
};

test('sign-up checks every field on the server', async () => {
    const signup = (form) => client()('POST', '/api/donor/signup', form);
    const cases = [
        [{ age: 16 }, /between 18 and 65/],
        [{ age: 70 }, /between 18 and 65/],
        [{ aadhar: '' }, /Aadhaar/],
        [{ aadhar: '12345' }, /Aadhaar/],
        [{ aadhar: '012345678901' }, /Aadhaar/],
        [{ father_name: '' }, /father/],
        [{ gender: 'x' }, /gender/],
        [{ bloodgroup: 'C+' }, /blood group/],
        [{ phone: '12345' }, /mobile/],
        [{ pin: '12' }, /pincode/],
        [{ address: ' ' }, /address/]
    ];
    for (const [change, message] of cases) {
        const res = await signup({ ...donorForm(`bad${Object.keys(change)[0]}`), ...change });
        assert.equal(res.status, 400, JSON.stringify(change));
        assert.match(res.data.message, message, JSON.stringify(change));
    }

    const form = donorForm('valid');
    form.aadhar = `${form.aadhar.slice(0, 4)} ${form.aadhar.slice(4, 8)} ${form.aadhar.slice(8)}`; // spaces allowed
    assert.equal((await signup(form)).status, 200);
    const [[row]] = await db.query('SELECT aadhar, pin, gender FROM donor WHERE email = ?', [form.email]);
    assert.deepEqual({ ...row }, { aadhar: form.aadhar.replace(/ /g, ''), pin: '462001', gender: 'male' });

    const again = await signup({ ...donorForm('sameaadhar'), aadhar: row.aadhar });
    assert.equal(again.status, 409);
    assert.match(again.data.message, /Aadhaar number is already registered/);
});

test('a donor must answer the health questions, all "no", to ask to donate', async () => {
    const bank = await createBank('selfcheck');
    const donor = await createDonor('selfcheck');
    const s = await loginAs('donor', donor);
    const ask = (self_check) => s('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check });

    assert.equal((await ask(undefined)).status, 400, 'no answers');
    assert.equal((await ask({ alcohol_24h: false })).status, 400, 'some answers missing');
    const drank = await ask({ ...SELF_CHECK_OK, alcohol_24h: true });
    assert.equal(drank.status, 400);
    assert.match(drank.data.message, /alcohol/);
    assert.equal((await ask(SELF_CHECK_OK)).status, 200);

    const [[don]] = await db.query('SELECT self_check FROM donation WHERE donor_id = ?', [donor.id]);
    assert.deepEqual(don.self_check, SELF_CHECK_OK, 'answers saved with the request');
});

test('a bank can only complete a donation after a passing screening', async () => {
    const bank = await createBank('screen');
    const donor = await createDonor('screen');
    const asBank = await loginAs('bank', bank);
    const asDonor = await loginAs('donor', donor);

    await asDonor('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check: SELF_CHECK_OK });
    const [[pending]] = await db.query('SELECT id FROM donation WHERE donor_id = ?', [donor.id]);
    const complete = (screening) => asBank('POST', `/api/bank/donation/complete/${pending.id}/${bank.id}/${donor.id}`, { screening });

    const early = await complete(SCREENING_OK);
    assert.equal(early.status, 400, 'not before it is approved');
    assert.match(early.data.message, /Approve/);
    await asBank('POST', `/api/bank/donation/approve/${pending.id}`, { donation_date: daysFromToday(1), donation_time: '10:00' });

    assert.equal((await complete(undefined)).status, 400, 'no screening');
    assert.equal((await complete({ ...SCREENING_OK, hemoglobin: '' })).status, 400, 'a reading missing');

    const low = await complete({ ...SCREENING_OK, hemoglobin: 11, no_alcohol: false });
    assert.equal(low.status, 400);
    assert.equal(low.data.problems.length, 2);
    assert.match(low.data.problems.join(' '), /Haemoglobin.*11/);
    assert.match(low.data.problems.join(' '), /alcohol/);

    const [[still]] = await db.query('SELECT status FROM donation WHERE id = ?', [pending.id]);
    assert.equal(still.status, 'approved', 'a failed screening changes nothing');
    const [stock] = await db.query('SELECT 1 FROM inventory WHERE bank_id = ?', [bank.id]);
    assert.equal(stock.length, 0, 'and adds no stock');

    assert.equal((await complete(SCREENING_OK)).status, 200);
    const [[done]] = await db.query('SELECT status, screening FROM donation WHERE id = ?', [pending.id]);
    assert.equal(done.status, 'completed');
    assert.deepEqual(done.screening, SCREENING_OK, 'readings saved with the donation');
});

test('a bank can defer a donor with a reason, and the donor can ask again', async () => {
    const bank = await createBank('defer');
    const other = await createBank('deferother');
    const donor = await createDonor('defer');
    const asBank = await loginAs('bank', bank);
    const asOther = await loginAs('bank', other);
    const asDonor = await loginAs('donor', donor);
    const id = await requestAndApprove(asDonor, asBank, bank, donor);

    assert.equal((await asBank('POST', `/api/bank/donation/defer/${id}`, {})).status, 400, 'reason needed');
    assert.equal((await asOther('POST', `/api/bank/donation/defer/${id}`, { reason: 'x' })).status, 404, 'not another bank');
    const deferred = await asBank('POST', `/api/bank/donation/defer/${id}`, {
        reason: 'Low haemoglobin (11.2)', screening: { ...SCREENING_OK, hemoglobin: 11.2, extra: 'dropped' }
    });
    assert.equal(deferred.status, 200);

    const [[row]] = await db.query('SELECT status, deferral_reason, screening FROM donation WHERE id = ?', [id]);
    assert.equal(row.status, 'deferred');
    assert.equal(row.deferral_reason, 'Low haemoglobin (11.2)');
    assert.equal(row.screening.hemoglobin, 11.2);
    assert.equal(row.screening.extra, undefined, 'only known readings are kept');

    const dash = await asDonor('GET', '/api/donor/dashboard');
    assert.equal(dash.data.data.donationHistory[0].deferral_reason, 'Low haemoglobin (11.2)', 'donor sees why');
    assert.equal(dash.data.data.nextEligibleDate, null, 'a deferral is not a donation');

    assert.equal((await asBank('POST', `/api/bank/donation/complete/${id}/${bank.id}/${donor.id}`, { screening: SCREENING_OK })).status, 400, 'deferred stays deferred');
    assert.equal((await asDonor('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check: SELF_CHECK_OK })).status, 200, 'can ask again');
});

test('a donor waits 90 days (men) or 120 days (women) between donations', async () => {
    const bank = await createBank('gap');
    const other = await createBank('gapother');
    const asBank = await loginAs('bank', bank);

    for (const [gender, days] of [['male', 90], ['female', 120]]) {
        const donor = await createDonor(`gap${gender}`, { gender });
        const asDonor = await loginAs('donor', donor);
        const id = await requestAndApprove(asDonor, asBank, bank, donor);
        assert.equal((await asBank('POST', `/api/bank/donation/complete/${id}/${bank.id}/${donor.id}`, { screening: SCREENING_OK })).status, 200);

        const dash = await asDonor('GET', '/api/donor/dashboard');
        assert.equal(dash.data.data.nextEligibleDate, daysFromToday(days), gender);
        assert.equal(dash.data.data.user.total_donation, 1, 'dashboard shows the count');

        const again = await asDonor('POST', '/api/donor/donation-request', { bank_id: other.id, self_check: SELF_CHECK_OK });
        assert.equal(again.status, 400, `${gender}: too soon`);
        assert.match(again.data.message, new RegExp(daysFromToday(days)));

        // Once the gap has passed, they may ask again
        await db.query('UPDATE donation_history SET donation_date = ? WHERE donor_id = ?', [daysFromToday(-days), donor.id]);
        assert.equal((await asDonor('POST', '/api/donor/donation-request', { bank_id: other.id, self_check: SELF_CHECK_OK })).status, 200, `${gender}: after the gap`);
    }

    // Two open requests at two banks can't both go through
    const donor = await createDonor('gaptwo');
    const asDonor = await loginAs('donor', donor);
    await requestAndApprove(asDonor, asBank, bank, donor);
    const second = await asDonor('POST', '/api/donor/donation-request', { bank_id: other.id, self_check: SELF_CHECK_OK });
    assert.equal(second.status, 400, 'one open request at a time');
});
