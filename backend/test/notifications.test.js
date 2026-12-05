// Emails sent when something changes: admin decisions on banks and camps,
// and each step of a donation. Email failures never break the action.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const {
    db, mail, start, createBank, createDonor, createAdmin, loginAs, SELF_CHECK_OK, SCREENING_OK
} = require('./helpers');
const { setMailOverride } = require('../utils/mailer');

let outbox = [];
before(async () => {
    await start();
    setMailOverride((message) => { outbox.push(message); });
});

// The emails sent while fn runs. Sending is not awaited by the routes, so
// give it a moment to land.
const sentDuring = async (fn) => {
    outbox = [];
    await fn();
    await new Promise((resolve) => setImmediate(resolve));
    return outbox;
};

test('a bank hears when the admin approves or rejects it, once', async () => {
    const admin = await loginAs('admin', await createAdmin('notifyadmin'));
    const yes = await createBank('notifyyes', { accepted: false });
    const no = await createBank('notifyno', { accepted: false });

    let sent = await sentDuring(() => admin('POST', `/api/admin/acceptBloodBank/${yes.id}`));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, yes.email);
    assert.match(sent[0].subject, /is approved/);
    assert.match(sent[0].text, /\/bank\/login/);

    sent = await sentDuring(() => admin('POST', `/api/admin/acceptBloodBank/${yes.id}`));
    assert.equal(sent.length, 0, 'no second email when nothing changed');

    sent = await sentDuring(() => admin('POST', `/api/admin/rejectBloodBank/${no.id}`));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, no.email);
    assert.match(sent[0].subject, /not approved/);

    sent = await sentDuring(() => admin('POST', '/api/admin/rejectBloodBank/999999999'));
    assert.equal(sent.length, 0, 'unknown bank, no email');
});

test('a camp organiser hears when the admin approves or rejects the camp', async () => {
    const admin = await loginAs('admin', await createAdmin('notifycampadmin'));
    const email = mail('organiser');
    const [r] = await db.query(
        `INSERT INTO blood_camp (camp_name, organizer_name, organizer_mobile_no, organizer_email_id, camp_date, state, district)
         VALUES ('E2E <Camp>', 'E2E Organiser', '9999999999', ?, '2027-01-15', 'Madhya Pradesh', 'Bhopal')`, [email]);
    try {
        let sent = await sentDuring(() => admin('POST', `/api/admin/acceptCamp/${r.insertId}`));
        assert.equal(sent.length, 1);
        assert.equal(sent[0].to, email);
        assert.match(sent[0].subject, /"E2E <Camp>" is approved/);
        assert.match(sent[0].text, /on Fri, 15 Jan 2027 in Bhopal/);
        assert.match(sent[0].html, /E2E &lt;Camp&gt;/, 'names are escaped in HTML');
        assert.doesNotMatch(sent[0].html, /<Camp>/);

        sent = await sentDuring(() => admin('POST', `/api/admin/rejectCamp/${r.insertId}`));
        assert.equal(sent.length, 1);
        assert.match(sent[0].subject, /not approved/);
    } finally {
        await db.query('DELETE FROM blood_camp WHERE camp_id = ?', [r.insertId]);
    }
});

test('each step of a donation emails the right person', async () => {
    const bank = await createBank('notifydon');
    const donor = await createDonor('notifydon');
    const asBank = await loginAs('bank', bank);
    const asDonor = await loginAs('donor', donor);

    let sent = await sentDuring(() => asDonor('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check: SELF_CHECK_OK }));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, bank.email, 'the bank hears about a new request');
    assert.match(sent[0].subject, /New donation request: E2E notifydon \(O\+\)/);

    const [[don]] = await db.query('SELECT id FROM donation WHERE donor_id = ?', [donor.id]);
    sent = await sentDuring(() => asBank('POST', `/api/bank/donation/approve/${don.id}`, { donation_date: '2027-02-03', donation_time: '14:30' }));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, donor.email);
    assert.match(sent[0].subject, /booked for Wed, 3 Feb 2027/);
    assert.match(sent[0].text, /at 2:30 pm/i);

    sent = await sentDuring(() => asBank('POST', `/api/bank/donation/complete/${don.id}/${bank.id}/${donor.id}`, { screening: SCREENING_OK }));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, donor.email);
    assert.match(sent[0].subject, /Thank you/);
    assert.match(sent[0].text, /You can donate again from/);

    sent = await sentDuring(() => asBank('POST', `/api/bank/donation/complete/${don.id}/${bank.id}/${donor.id}`, { screening: SCREENING_OK }));
    assert.equal(sent.length, 0, 'a refused action sends nothing');
});

test('a deferred donor is told why', async () => {
    const bank = await createBank('notifydefer');
    const donor = await createDonor('notifydefer');
    const asBank = await loginAs('bank', bank);
    await (await loginAs('donor', donor))('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check: SELF_CHECK_OK });
    const [[don]] = await db.query('SELECT id FROM donation WHERE donor_id = ?', [donor.id]);

    const sent = await sentDuring(() => asBank('POST', `/api/bank/donation/defer/${don.id}`, { reason: 'Low haemoglobin (11.8)' }));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, donor.email);
    assert.match(sent[0].subject, /deferred/);
    assert.match(sent[0].text, /Reason: Low haemoglobin \(11\.8\)/);
});

test('a failing email never breaks the action', async () => {
    const bank = await createBank('notifyfail');
    const donor = await createDonor('notifyfail');
    setMailOverride(() => { throw new Error('SMTP down'); });
    try {
        const res = await (await loginAs('donor', donor))('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check: SELF_CHECK_OK });
        assert.equal(res.status, 200);
        await new Promise((resolve) => setImmediate(resolve));
    } finally {
        setMailOverride((message) => { outbox.push(message); });
    }
});
