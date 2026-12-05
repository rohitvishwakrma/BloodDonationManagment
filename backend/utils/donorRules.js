// Who may register as a donor, and who may give blood today.
//
// The limits follow India's NBTC donor selection guidelines (2017). They are
// the minimum the app enforces: the bank's doctor still makes the final call
// and can defer a donor for any other reason.
const db = require('../config/db');

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS = ['male', 'female', 'other'];

const MIN_AGE = 18;
const MAX_AGE = 65;

// Days between whole-blood donations
const GAP_DAYS = { male: 90, female: 120, other: 120 };

// Questions the donor answers when asking to donate. Every answer must be "no".
const SELF_CHECK = {
    alcohol_24h: 'had alcohol in the last 24 hours',
    illness: 'fever, cold or any other illness right now',
    antibiotics: 'taking antibiotics or other medicine',
    tattoo_surgery_12m: 'a tattoo, piercing or surgery in the last 12 months'
};

// Readings the bank takes before the donation: [label, min, max]
const VITALS = {
    weight_kg: ['Weight (kg)', 45, 300],
    hemoglobin: ['Haemoglobin (g/dL)', 12.5, 20],
    bp_systolic: ['Blood pressure, upper (mmHg)', 100, 140],
    bp_diastolic: ['Blood pressure, lower (mmHg)', 60, 90],
    pulse: ['Pulse (per minute)', 60, 100],
    temperature_c: ['Temperature (°C)', 35, 37.5]
};

// Things the bank staff confirm before the donation
const CONFIRMS = {
    no_alcohol: 'Donor is not under the influence of alcohol',
    no_illness: 'Donor has no illness, infection or fever'
};

const text = (v) => (typeof v === 'string' ? v.trim() : '');

// Checks and tidies a sign-up form. Returns { error } or { donor }.
const checkSignup = (body) => {
    const donor = {
        name: text(body.name),
        age: Number(body.age),
        gender: text(body.gender).toLowerCase(),
        bloodgroup: text(body.bloodgroup).toUpperCase(),
        email: text(body.email).toLowerCase(),
        phone: text(body.phone),
        address: text(body.address),
        aadhar: text(body.aadhar).replace(/[\s-]/g, ''),
        father_name: text(body.father_name),
        pin: text(body.pin)
    };

    if (!donor.name) return { error: 'Please enter your full name' };
    if (!Number.isInteger(donor.age) || donor.age < MIN_AGE || donor.age > MAX_AGE) {
        return { error: `Donors must be between ${MIN_AGE} and ${MAX_AGE} years old` };
    }
    if (!/^[2-9]\d{11}$/.test(donor.aadhar)) return { error: 'Please enter a valid 12-digit Aadhaar number' };
    if (!donor.father_name) return { error: "Please enter your father's name" };
    if (!GENDERS.includes(donor.gender)) return { error: 'Please select your gender' };
    if (!BLOOD_GROUPS.includes(donor.bloodgroup)) return { error: 'Please select your blood group' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(donor.email)) return { error: 'Please enter a valid email address' };
    if (!/^[6-9]\d{9}$/.test(donor.phone)) return { error: 'Please enter a valid 10-digit mobile number' };
    if (!donor.address) return { error: 'Please enter your address' };
    if (!/^[1-9]\d{5}$/.test(donor.pin)) return { error: 'Please enter a valid 6-digit pincode' };

    return { donor };
};

const toDateString = (d) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// The first day the donor may give blood again, or null if they may today.
const nextEligibleDate = async (donorId) => {
    const [[row]] = await db.query(
        `SELECT d.gender, MAX(h.donation_date) AS last_date
         FROM donor d LEFT JOIN donation_history h ON h.donor_id = d.id
         WHERE d.id = ? GROUP BY d.id`,
        [donorId]
    );
    if (!row || !row.last_date) return null;
    const gap = GAP_DAYS[String(row.gender).toLowerCase()] || GAP_DAYS.other;
    const next = new Date(row.last_date);
    next.setDate(next.getDate() + gap);
    const today = toDateString(new Date());
    const nextDay = toDateString(next);
    return nextDay > today ? nextDay : null;
};

// The donor's answers when asking to donate. Returns { error } or { answers }.
const checkSelfCheck = (answers) => {
    if (!answers || typeof answers !== 'object') {
        return { error: 'Please answer the health questions before asking to donate' };
    }
    for (const [key, what] of Object.entries(SELF_CHECK)) {
        if (typeof answers[key] !== 'boolean') {
            return { error: 'Please answer every health question' };
        }
        if (answers[key]) {
            return { error: `You can't donate today: you said you have ${what}. Please ask again when that no longer applies.` };
        }
    }
    return { answers: Object.fromEntries(Object.keys(SELF_CHECK).map((k) => [k, false])) };
};

// The bank's screening. Returns { error, problems } or { screening }.
const checkScreening = (input) => {
    if (!input || typeof input !== 'object') {
        return { error: 'Please fill in the health screening first', problems: [] };
    }
    const screening = {};
    const problems = [];
    for (const [key, [label, min, max]] of Object.entries(VITALS)) {
        const value = Number(input[key]);
        if (input[key] === '' || input[key] === null || input[key] === undefined || !Number.isFinite(value)) {
            return { error: `Please enter ${label}`, problems: [] };
        }
        screening[key] = value;
        if (value < min || value > max) problems.push(`${label} is ${value}; it must be ${min}–${max}`);
    }
    for (const [key, label] of Object.entries(CONFIRMS)) {
        screening[key] = input[key] === true;
        if (!screening[key]) problems.push(`Not confirmed: ${label.toLowerCase()}`);
    }
    if (problems.length) {
        return { error: 'This donor cannot donate today. Defer the donation instead.', problems };
    }
    return { screening };
};

module.exports = {
    BLOOD_GROUPS, GAP_DAYS, SELF_CHECK, VITALS, CONFIRMS,
    checkSignup, nextEligibleDate, checkSelfCheck, checkScreening, toDateString
};
