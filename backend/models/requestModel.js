// Urgent blood requests: checking, storing, listing, and finding donors to tell.
const db = require('../config/db');
const { BLOOD_GROUPS } = require('../utils/donorRules');

// Who can give red cells to whom: patient's group -> donor groups
const DONORS_FOR = {
    'O-': ['O-'],
    'O+': ['O+', 'O-'],
    'A-': ['A-', 'O-'],
    'A+': ['A+', 'A-', 'O+', 'O-'],
    'B-': ['B-', 'O-'],
    'B+': ['B+', 'B-', 'O+', 'O-'],
    'AB-': ['AB-', 'A-', 'B-', 'O-'],
    'AB+': BLOOD_GROUPS
};

const MAX_DAYS_AHEAD = 30;
// Never email more donors than this for one request
const MAX_DONORS_EMAILED = 200;

const text = (v) => (typeof v === 'string' ? v.trim() : '');

const localDate = (d) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Checks and tidies a request form. Returns { error } or { request }.
const checkRequest = (body) => {
    const r = {
        patient_name: text(body.patient_name),
        blood_group: text(body.blood_group).toUpperCase(),
        units: Number(body.units),
        hospital: text(body.hospital),
        state: text(body.state),
        district: text(body.district),
        pin: text(body.pin),
        contact_name: text(body.contact_name),
        contact_phone: text(body.contact_phone),
        contact_email: text(body.contact_email).toLowerCase(),
        needed_by: text(body.needed_by),
        note: text(body.note) || null
    };

    const today = new Date();
    const last = new Date();
    last.setDate(last.getDate() + MAX_DAYS_AHEAD);

    if (!r.patient_name || r.patient_name.length > 100) return { error: "Please enter the patient's name" };
    if (!BLOOD_GROUPS.includes(r.blood_group)) return { error: 'Please select the blood group needed' };
    if (!Number.isInteger(r.units) || r.units < 1 || r.units > 10) return { error: 'Units needed must be between 1 and 10' };
    if (!r.hospital || r.hospital.length > 200) return { error: 'Please enter the hospital name' };
    if (!r.state || r.state.length > 50) return { error: 'Please select the state' };
    if (!r.district || r.district.length > 50) return { error: 'Please select the district' };
    if (!/^[1-9]\d{5}$/.test(r.pin)) return { error: "Please enter the hospital's 6-digit pincode" };
    if (!r.contact_name || r.contact_name.length > 100) return { error: 'Please enter a contact name' };
    if (!/^[6-9]\d{9}$/.test(r.contact_phone)) return { error: 'Please enter a valid 10-digit mobile number' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.contact_email) || r.contact_email.length > 100) {
        return { error: 'Please enter a valid email address' };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.needed_by) || r.needed_by < localDate(today) || r.needed_by > localDate(last)) {
        return { error: `"Needed by" must be a date from today to ${MAX_DAYS_AHEAD} days ahead` };
    }
    if (r.note && r.note.length > 500) return { error: 'Please keep the note under 500 characters' };
    return { request: r };
};

const createRequest = async (r) => {
    const [result] = await db.query(
        `INSERT INTO blood_request (patient_name, blood_group, units, hospital, state, district, pin,
            contact_name, contact_phone, contact_email, needed_by, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [r.patient_name, r.blood_group, r.units, r.hospital, r.state, r.district, r.pin,
            r.contact_name, r.contact_phone, r.contact_email, r.needed_by, r.note]
    );
    return result.insertId;
};

const getRequest = async (id) => {
    const [[row]] = await db.query('SELECT * FROM blood_request WHERE id = ?', [id]);
    return row || null;
};

// Approved requests still needed. The patient's name and the contact details
// only for logged-in users (donors, banks, admins), not the public.
const listOpenRequests = async (withContact) => {
    const [rows] = await db.query(
        `SELECT id, blood_group, units, hospital, state, district, needed_by, note, created_at
                ${withContact ? ', patient_name, contact_name, contact_phone' : ''}
         FROM blood_request
         WHERE status = 'open' AND needed_by >= CURDATE()
         ORDER BY needed_by, created_at`
    );
    return rows;
};

const listAllRequests = async () => {
    const [rows] = await db.query('SELECT * FROM blood_request ORDER BY created_at DESC LIMIT 500');
    return rows;
};

// Changes the status only if it is currently one of from. Returns true if it did.
const setRequestStatus = async (id, from, to) => {
    const [result] = await db.query(
        'UPDATE blood_request SET status = ? WHERE id = ? AND status IN (?)', [to, id, from]);
    return result.affectedRows === 1;
};

// Donors who can give to this patient, live in the same area (first three
// digits of the pincode), want these emails, and may donate today (the same
// 90/120-day gap as donorRules.nextEligibleDate).
const matchingDonors = async (request) => {
    const [rows] = await db.query(
        `SELECT d.id, d.name, d.email, d.bloodgroup
         FROM donor d
         WHERE d.bloodgroup IN (?)
           AND d.notify_urgent = 1
           AND d.pin IS NOT NULL AND LEFT(d.pin, 3) = LEFT(?, 3)
           AND NOT EXISTS (
               SELECT 1 FROM donation_history h
               WHERE h.donor_id = d.id
                 AND h.donation_date > CURDATE() - INTERVAL IF(LOWER(d.gender) = 'male', 90, 120) DAY
           )
         ORDER BY d.id
         LIMIT ?`,
        [DONORS_FOR[request.blood_group] || [request.blood_group], request.pin, MAX_DONORS_EMAILED]
    );
    return rows;
};

const setDonorsNotified = async (id, count) => {
    await db.query('UPDATE blood_request SET donors_notified = ? WHERE id = ?', [count, id]);
};

module.exports = {
    DONORS_FOR, MAX_DONORS_EMAILED,
    checkRequest, createRequest, getRequest, listOpenRequests, listAllRequests,
    setRequestStatus, matchingDonors, setDonorsNotified
};
