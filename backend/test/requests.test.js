// Urgent blood requests: posting, admin approval, which donors are emailed,
// what the public sees, and donors' alert settings.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const {
    db, mail, start, client, createBank, createDonor, createAdmin, loginAs, SELF_CHECK_OK, SCREENING_OK
} = require('./helpers');
const { setMailOverride } = require('../utils/mailer');

let outbox = [];
before(async () => {
    await start();
    setMailOverride((message) => { outbox.push(message); });
});

const sentDuring = async (fn) => {
    outbox = [];
    const result = await fn();
    await new Promise((resolve) => setImmediate(resolve));
    return { result, sent: outbox };
};

const daysFromToday = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// An unusual pincode area, so donors already in the database don't match
const AREA = '799';
const requestForm = (name, changes = {}) => ({
    patient_name: `E2E Patient ${name}`, blood_group: 'B-', units: 2, hospital: 'E2E Hospital',
    state: 'Madhya Pradesh', district: 'Bhopal', pin: `${AREA}010`,
    contact_name: 'E2E Contact', contact_phone: '9876500000', contact_email: mail(`req${name}`),
    needed_by: daysFromToday(2), note: 'Surgery on Friday', ...changes
});

const post = (form) => client()('POST', '/api/requests', form);
const idOf = async (email) => (await db.query('SELECT id FROM blood_request WHERE contact_email = ?', [email]))[0][0].id;

test('a request form is checked on the server', async () => {
    const cases = [
        [{ blood_group: 'C+' }, /blood group/],
        [{ units: 0 }, /between 1 and 10/],
        [{ units: 11 }, /between 1 and 10/],
        [{ pin: '12' }, /pincode/],
        [{ contact_phone: '12345' }, /mobile/],
        [{ contact_email: 'nope' }, /email/],
        [{ needed_by: daysFromToday(-1) }, /Needed by/],
        [{ needed_by: daysFromToday(31) }, /Needed by/],
        [{ hospital: '' }, /hospital/],
        [{ note: 'x'.repeat(501) }, /500/]
    ];
    for (const [change, message] of cases) {
        const res = await post(requestForm('bad', change));
        assert.equal(res.status, 400, JSON.stringify(change));
        assert.match(res.data.message, message);
    }
});

test('a new request waits for the admin, who is emailed, and is not public yet', async () => {
    const admin = await createAdmin('reqadmin');
    const form = requestForm('wait');
    const { result, sent } = await sentDuring(() => post(form));
    assert.equal(result.status, 200);

    const toRequester = sent.find((m) => m.to === form.contact_email);
    assert.match(toRequester.subject, /We received your request for B- blood/);
    const toAdmin = sent.find((m) => m.to === admin.email);
    assert.match(toAdmin.subject, /waiting for approval: B- in Bhopal/);

    const [[row]] = await db.query('SELECT id, status FROM blood_request WHERE contact_email = ?', [form.contact_email]);
    assert.equal(row.status, 'pending');
    const list = await client()('GET', '/api/requests');
    assert.ok(list.data.requests.every((r) => r.id !== row.id), 'not listed');
});

test('approving emails only matching, eligible, nearby donors who want it', async () => {
    const admin = await loginAs('admin', await createAdmin('reqapprove'));
    const pin = `${AREA}021`;
    const match = await createDonor('reqmatch', { bloodgroup: 'O-', pin });
    const sameGroup = await createDonor('reqsame', { bloodgroup: 'B-', pin: `${AREA}999` });
    const wrongGroup = await createDonor('reqwrong', { bloodgroup: 'A+', pin });
    const farAway = await createDonor('reqfar', { bloodgroup: 'O-', pin: '110001' });
    const optedOut = await createDonor('reqoptout', { bloodgroup: 'O-', pin });
    const recent = await createDonor('reqrecent', { bloodgroup: 'O-', pin });

    assert.equal((await (await loginAs('donor', optedOut))('PUT', '/api/donor/alerts', { pin, notify_urgent: false })).status, 200);

    // recent gave blood today
    const bank = await createBank('reqbank');
    const asBank = await loginAs('bank', bank);
    await (await loginAs('donor', recent))('POST', '/api/donor/donation-request', { bank_id: bank.id, self_check: SELF_CHECK_OK });
    const [[don]] = await db.query('SELECT id FROM donation WHERE donor_id = ?', [recent.id]);
    await asBank('POST', `/api/bank/donation/approve/${don.id}`, { donation_date: daysFromToday(0), donation_time: '09:00' });
    await asBank('POST', `/api/bank/donation/complete/${don.id}/${bank.id}/${recent.id}`, { screening: SCREENING_OK });

    const form = requestForm('approve');
    await post(form);
    const id = await idOf(form.contact_email);
    const { result, sent } = await sentDuring(() => admin('POST', `/api/admin/requests/${id}/approve`));
    assert.equal(result.status, 200);

    const ours = [match, sameGroup, wrongGroup, farAway, optedOut, recent].map((d) => d.email);
    const emailed = sent.map((m) => m.to).filter((to) => ours.includes(to)).sort();
    assert.deepEqual(emailed, [match.email, sameGroup.email].sort(), 'O- and B- nearby; not A+, far, opted out or recent');

    const toDonor = sent.find((m) => m.to === match.email);
    assert.match(toDonor.subject, /Urgent: B- blood needed in Bhopal/);
    assert.match(toDonor.text, /please call E2E Contact, 9876500000/);
    assert.match(toDonor.text, /untick "Email me about urgent requests"/);
    assert.equal(sent.filter((m) => m.to === match.email).length, 1, 'one email each');
    assert.ok(sent.every((m) => !Array.isArray(m.to) && !m.cc && !m.bcc), 'no shared recipient lists');

    const toRequester = sent.find((m) => m.to === form.contact_email);
    assert.match(toRequester.subject, /is live/);
    assert.match(toRequester.text, /We emailed \d+ registered donor/);

    assert.equal((await admin('POST', `/api/admin/requests/${id}/approve`)).status, 400, 'not twice');
    assert.equal((await admin('POST', `/api/admin/requests/${id}/reject`)).status, 400, 'an open one cannot be rejected');
});

test('the public sees open requests without contact details; logged-in users see them', async () => {
    const admin = await loginAs('admin', await createAdmin('reqpublic'));
    const form = requestForm('public', { blood_group: 'AB+' });
    await post(form);
    const id = await idOf(form.contact_email);
    await admin('POST', `/api/admin/requests/${id}/approve`);

    const anon = await client()('GET', '/api/requests');
    const seen = anon.data.requests.find((r) => r.id === id);
    assert.equal(seen.blood_group, 'AB+');
    assert.equal(seen.hospital, 'E2E Hospital');
    assert.equal(seen.contact_phone, undefined, 'no phone for the public');
    assert.equal(seen.patient_name, undefined, 'no patient name for the public');

    const donor = await createDonor('reqviewer');
    const asDonor = await loginAs('donor', donor);
    const mine = (await asDonor('GET', '/api/requests')).data.requests.find((r) => r.id === id);
    assert.equal(mine.contact_phone, '9876500000');

    assert.equal((await admin('POST', `/api/admin/requests/${id}/close`)).status, 200);
    const after = await client()('GET', '/api/requests');
    assert.ok(!after.data.requests.some((r) => r.id === id), 'closed requests are not listed');

    // A request past its date is not listed either
    const old = requestForm('old');
    await post(old);
    const oldId = await idOf(old.contact_email);
    await admin('POST', `/api/admin/requests/${oldId}/approve`);
    await db.query('UPDATE blood_request SET needed_by = CURDATE() - INTERVAL 1 DAY WHERE id = ?', [oldId]);
    assert.ok(!(await client()('GET', '/api/requests')).data.requests.some((r) => r.id === oldId));
});

test('a rejected request is not shown and the requester is told', async () => {
    const admin = await loginAs('admin', await createAdmin('reqreject'));
    const form = requestForm('reject');
    await post(form);
    const id = await idOf(form.contact_email);

    const { result, sent } = await sentDuring(() => admin('POST', `/api/admin/requests/${id}/reject`));
    assert.equal(result.status, 200);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, form.contact_email);
    assert.match(sent[0].subject, /not approved/);
    assert.equal((await admin('POST', `/api/admin/requests/${id}/close`)).status, 400);

    const donorSession = await loginAs('donor', await createDonor('reqnotadmin'));
    assert.equal((await donorSession('POST', `/api/admin/requests/${id}/approve`)).status, 403, 'admins only');
});

test('donors set their pincode and whether to get alerts', async () => {
    const donor = await createDonor('reqalerts');
    const s = await loginAs('donor', donor);
    assert.equal((await s('PUT', '/api/donor/alerts', { pin: '12', notify_urgent: true })).status, 400);
    assert.equal((await s('PUT', '/api/donor/alerts', { pin: '', notify_urgent: true })).status, 400, 'pincode needed for alerts');
    assert.equal((await s('PUT', '/api/donor/alerts', { pin: '462016', notify_urgent: false })).status, 200);

    const dash = await s('GET', '/api/donor/dashboard');
    assert.equal(dash.data.data.user.pin, '462016');
    assert.equal(dash.data.data.user.notify_urgent, 0);
});

test('posting is limited per network', async () => {
    let status = 200;
    for (let i = 0; i < 6 && status === 200; i++) {
        status = (await post(requestForm(`flood${i}`))).status;
    }
    assert.equal(status, 429);
});
