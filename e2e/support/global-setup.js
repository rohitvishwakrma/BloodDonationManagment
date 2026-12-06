// Creates the accounts and records the browser tests need, through the real
// API where passwords are involved and straight in the database otherwise.
// Everything is named pw-<name>-<run>@example.invalid so teardown can find it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db, addAdmin } = require('./db');
const { API_URL } = require('../playwright.config');
const { FIXTURES_FILE, today, addDays } = require('./data');

const run = `${Date.now()}`;
const mail = (name) => `pw-${name}-${run}@example.invalid`;
let aadharCount = 0;
const aadhar = () => `8${(run.slice(-8) + String(aadharCount++).padStart(3, '0')).slice(-11)}`;

const post = async (url, body) => {
    const res = await fetch(API_URL + url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`POST ${url}: ${res.status} ${JSON.stringify(data)}`);
    return data;
};

const createBank = async (name, { accepted = true } = {}) => {
    const bank = {
        Blood_Bank_Name: `PW Bank ${name} ${run}`,
        Hospital_Name: `PW Hospital ${name}`,
        Category: 'Govt',
        Person_Name: 'PW Contact',
        Email: mail(`bank-${name}`),
        Contact_No: '9876543210',
        Licence_No: `LIC-${name}-${run}`,
        License_Issue: '2024-01-01',
        License_Expiry: '2030-01-01',
        state: 'Madhya Pradesh',
        district: 'Bhopal',
        Address: `${name} Street, Bhopal`,
        Pincode: '462001',
        password: 'Bank1234',
        re_password: 'Bank1234'
    };
    const { bankId } = await post('/api/bank/register', bank);
    if (accepted) await db.query("UPDATE bank SET Action = 'accepted' WHERE bank_id = ?", [bankId]);
    return { id: bankId, name: bank.Blood_Bank_Name, email: bank.Email, password: bank.password };
};

const createDonor = async (name, { bloodgroup = 'O+', gender = 'male' } = {}) => {
    const donor = {
        name: `PW Donor ${name} ${run}`, age: 30, gender, bloodgroup, email: mail(`donor-${name}`),
        aadhar: aadhar(), father_name: 'PW Father', phone: '9999999999',
        address: 'PW Address, Bhopal', pin: '462001', password: 'Donor1234', re_password: 'Donor1234'
    };
    const { donorId } = await post('/api/donor/signup', donor);
    return { id: donorId, name: donor.name, email: donor.email, password: donor.password, bloodgroup };
};

const addDonation = async (bank, donor, status) => {
    const [res] = await db.query(
        'INSERT INTO donation (bank_id, donor_id, blood_type, donation_date, donation_time, status) VALUES (?, ?, ?, ?, ?, ?)',
        [bank.id, donor.id, donor.bloodgroup, status === 'approved' ? today() : null, status === 'approved' ? '10:00:00' : null, status]);
    return res.insertId;
};

const addCamp = async (name, { status, date }) => {
    const camp = {
        organization_type: 'Charitable', organization_name: `PW Org ${name}`, camp_name: `PW Camp ${name} ${run}`,
        organizer_name: 'PW Organizer', organizer_mobile_no: '9876543210', organizer_email_id: mail(`camp-${name}`),
        camp_date: date, camp_address: `${name} Hall, Bhopal`, state: 'Madhya Pradesh', district: 'Bhopal',
        start_time: '09:00:00', end_time: '15:00:00', Action: status
    };
    const [res] = await db.query('INSERT INTO blood_camp SET ?', [camp]);
    return { id: res.insertId, name: camp.camp_name, date };
};

const addRequest = async (name, { status, group }) => {
    const request = {
        patient_name: `PW Patient ${name}`, blood_group: group, units: 2, hospital: `PW Hospital ${name} ${run}`,
        state: 'Madhya Pradesh', district: 'Bhopal', pin: '462001', contact_name: 'PW Relative',
        contact_phone: '9876500000', contact_email: mail(`request-${name}`), needed_by: addDays(2),
        note: `PW note ${name} ${run}`, status
    };
    const [res] = await db.query('INSERT INTO blood_request SET ?', [request]);
    return { id: res.insertId, hospital: request.hospital, note: request.note, group };
};

// A reset link for this account, as if the donor had asked for one by email
const addResetLink = async (type, accountId) => {
    const token = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    await db.query(
        `INSERT INTO password_reset (account_type, account_id, token_hash, expires_at)
         VALUES (?, ?, ?, NOW() + INTERVAL 30 MINUTE)`, [type, accountId, hash]);
    return token;
};

module.exports = async () => {
    // --- Admin ---
    const adminPassword = 'Admin1234';
    const adminResult = await addAdmin({
        username: `pw-admin-${run}`, email: mail('admin'), password: adminPassword, re_password: adminPassword
    });
    if (adminResult.error) throw new Error(`Could not create admin: ${adminResult.error}`);
    const admin = { username: adminResult.username, email: adminResult.email, password: adminPassword };

    // --- Banks ---
    const bank = await createBank('main');              // login, dashboard, stock, donor search
    const bankProfile = await createBank('profile');    // profile edit
    const bankReset = await createBank('reset');        // admin resets password, then forced change
    const bankPending = await createBank('pending', { accepted: false });
    const bankToAccept = await createBank('accept', { accepted: false });
    const bankToReject = await createBank('reject', { accepted: false });

    // Stock for the main bank: two A+ units with expiry dates (one to issue,
    // one to discard) and 7 older AB- units without dates.
    const donorUnits = await createDonor('units', { bloodgroup: 'A+' });
    for (let i = 0; i < 2; i++) {
        await db.query(
            `INSERT INTO donation_history (bank_id, donor_id, blood_group, donation_date, expiry_date, status)
             VALUES (?, ?, 'A+', ?, ?, 'available')`, [bank.id, donorUnits.id, addDays(-40), addDays(2 + i)]);
    }
    await db.query(
        `INSERT INTO inventory (bank_id, bloodgroup, quantity, last_updated_date) VALUES (?, 'A+', 2, CURDATE()), (?, 'AB-', 7, CURDATE())
         ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)`, [bank.id, bank.id]);

    // --- Donors ---
    const donor = await createDonor('main', { bloodgroup: 'O+' });        // login, dashboard, ask to donate
    const donorProfile = await createDonor('profile', { bloodgroup: 'B+' });
    const donorReset = await createDonor('reset', { bloodgroup: 'A-' });
    const donorPending = await createDonor('pending', { bloodgroup: 'B-' });   // bank approves
    const donorComplete = await createDonor('complete', { bloodgroup: 'AB+' }); // bank screens and completes
    const donorDefer = await createDonor('defer', { bloodgroup: 'O-' });       // bank defers
    const donorRecent = await createDonor('recent', { bloodgroup: 'O+' });     // gave blood today

    await addDonation(bank, donorPending, 'pending');
    await addDonation(bank, donorComplete, 'approved');
    await addDonation(bank, donorDefer, 'approved');
    await db.query(
        `INSERT INTO donation_history (bank_id, donor_id, blood_group, donation_date, expiry_date, status)
         VALUES (?, ?, 'O+', CURDATE(), ?, 'issued')`, [bankProfile.id, donorRecent.id, addDays(42)]);

    // --- Camps and urgent requests ---
    const campDate = addDays(3);
    const campAccepted = await addCamp('open', { status: 'accepted', date: campDate });
    const campToAccept = await addCamp('accept', { status: 'pending', date: campDate });
    const campToReject = await addCamp('reject', { status: 'pending', date: campDate });

    const requestOpen = await addRequest('open', { status: 'open', group: 'B+' });
    const requestToClose = await addRequest('close', { status: 'open', group: 'O-' });
    const requestToApprove = await addRequest('approve', { status: 'pending', group: 'A+' });
    const requestToReject = await addRequest('reject', { status: 'pending', group: 'AB-' });

    // --- Reset links ---
    const resetToken = await addResetLink('donor', donorReset.id);

    const fixtures = {
        run, admin,
        bank, bankProfile, bankReset, bankPending, bankToAccept, bankToReject,
        donor, donorProfile, donorReset, donorPending, donorComplete, donorDefer, donorRecent,
        campAccepted, campToAccept, campToReject,
        requestOpen, requestToClose, requestToApprove, requestToReject,
        resetToken,
        // For records the tests create through the pages
        newEmails: {
            donor: mail('signup'), bank: mail('registration'), camp: mail('camp-new'),
            request: mail('request-new'), admin: mail('admin-new'), adminUsername: `pw-admin-new-${run}`
        }
    };
    fs.mkdirSync(path.dirname(FIXTURES_FILE), { recursive: true });
    fs.writeFileSync(FIXTURES_FILE, JSON.stringify(fixtures, null, 2));
    // The connection stays open: teardown runs in this same process and closes it
};
