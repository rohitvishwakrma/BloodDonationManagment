// Emails people when something they are waiting on changes.
//
// Each function looks up what it needs, then sends without waiting. A failure
// is logged and never reaches the caller: the action itself (approving a bank,
// completing a donation, ...) has already succeeded and must still answer OK.
const db = require('../config/db');
const { sendMail, frontendUrl, escapeHtml } = require('./mailer');
const { nextEligibleDate } = require('./donorRules');

// Written out here rather than with toLocaleString, whose output depends on
// the server's locale data
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// A date such as 2026-12-10 as "Thu, 10 Dec 2026"
const longDate = (value) => {
    if (!value) return '';
    const d = value instanceof Date ? value : new Date(`${String(value).slice(0, 10)}T00:00:00`);
    return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

// 14:30:00 as "2:30 pm"
const shortTime = (value) => {
    if (!value) return '';
    const [h, m] = String(value).split(':').map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

// One email: a greeting, some lines of text, and an optional button link.
// lines are plain text; the HTML version escapes them.
const send = ({ to, name, subject, lines, link }) => {
    if (!to) return;
    const url = link ? `${frontendUrl()}${link.path}` : null;
    const text = [`Hello ${name},`, '', ...lines, ...(url ? ['', `${link.label}: ${url}`] : []), '', '— Blood Bank Management'].join('\n');
    const html =
        `<p>Hello ${escapeHtml(name)},</p>` +
        lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('') +
        (url ? `<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#BF222B;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">${escapeHtml(link.label)}</a></p>` : '') +
        '<p style="color:#888">— Blood Bank Management</p>';
    sendMail({ to, subject, text, html });
};

// Runs a notifier, logging instead of throwing
const safely = (fn) => async (...args) => {
    try {
        await fn(...args);
    } catch (err) {
        console.error('Notification failed:', err.message);
    }
};

// ---------- Admin decisions ----------

// tempPassword: the bank registered before banks chose a password, so the
// admin was shown a one-time password for it. It is never put in an email.
const bankDecided = safely(async (bankId, status, { tempPassword = false } = {}) => {
    const [[bank]] = await db.query('SELECT Blood_Bank_Name, Person_Name, Email FROM bank WHERE bank_id = ?', [bankId]);
    if (!bank) return;
    const name = bank.Person_Name || bank.Blood_Bank_Name;
    if (status === 'accepted') {
        send({
            to: bank.Email, name,
            subject: `${bank.Blood_Bank_Name} is approved`,
            lines: [
                `Good news: the admin has approved ${bank.Blood_Bank_Name}.`,
                tempPassword
                    ? 'To log in, use "Forgot password?" on the login page to choose your password, ' +
                      'or ask the admin for the temporary password.'
                    : 'You can now log in with your email and the password you chose when you registered. ' +
                      'If you have forgotten it, use "Forgot password?" on the login page.'
            ],
            link: { label: 'Log in', path: '/bank/login' }
        });
    } else {
        send({
            to: bank.Email, name,
            subject: `${bank.Blood_Bank_Name} registration was not approved`,
            lines: [
                `The admin did not approve the registration of ${bank.Blood_Bank_Name}.`,
                'If you think this is a mistake, please contact us.'
            ],
            link: { label: 'Contact us', path: '/contact' }
        });
    }
});

const campDecided = safely(async (campId, status) => {
    const [[camp]] = await db.query(
        'SELECT camp_name, organizer_name, organizer_email_id, camp_date, district FROM blood_camp WHERE camp_id = ?', [campId]);
    if (!camp) return;
    const when = `${longDate(camp.camp_date)} in ${camp.district}`;
    if (status === 'accepted') {
        send({
            to: camp.organizer_email_id, name: camp.organizer_name,
            subject: `Your blood camp "${camp.camp_name}" is approved`,
            lines: [
                `The admin has approved "${camp.camp_name}" on ${when}.`,
                'It is now listed on the website, where donors can find it.'
            ],
            link: { label: 'See the camp list', path: '/camp/search' }
        });
    } else {
        send({
            to: camp.organizer_email_id, name: camp.organizer_name,
            subject: `Your blood camp "${camp.camp_name}" was not approved`,
            lines: [
                `The admin did not approve "${camp.camp_name}" on ${when}.`,
                'If you think this is a mistake, please contact us.'
            ],
            link: { label: 'Contact us', path: '/contact' }
        });
    }
});

// ---------- Donations ----------

const donationDetails = async (donationId) => {
    const [[row]] = await db.query(
        `SELECT d.donation_date, d.donation_time, d.deferral_reason, d.donor_id,
                dn.name AS donor_name, dn.email AS donor_email, dn.bloodgroup,
                b.Blood_Bank_Name AS bank_name, b.Email AS bank_email, b.Person_Name AS bank_person,
                b.Address AS bank_address, b.district AS bank_district, b.Conatct_No AS bank_phone
         FROM donation d
         JOIN donor dn ON dn.id = d.donor_id
         JOIN bank b ON b.bank_id = d.bank_id
         WHERE d.id = ?`,
        [donationId]
    );
    return row;
};

// The donor asked to donate: tell the bank
const donationRequested = safely(async (donationId) => {
    const d = await donationDetails(donationId);
    if (!d) return;
    send({
        to: d.bank_email, name: d.bank_person || d.bank_name,
        subject: `New donation request: ${d.donor_name} (${d.bloodgroup})`,
        lines: [
            `${d.donor_name}, blood group ${d.bloodgroup}, would like to donate at ${d.bank_name}.`,
            'They answered the health questions and none apply. Approve the request and set a date from your dashboard.'
        ],
        link: { label: 'Open dashboard', path: '/bank/dashboard' }
    });
});

// The bank approved the request and set (or changed) the date
const donationScheduled = safely(async (donationId) => {
    const d = await donationDetails(donationId);
    if (!d) return;
    const where = [d.bank_address, d.bank_district].filter(Boolean).join(', ');
    send({
        to: d.donor_email, name: d.donor_name,
        subject: `Your donation at ${d.bank_name} is booked for ${longDate(d.donation_date)}`,
        lines: [
            `${d.bank_name} has approved your request to donate blood.`,
            `When: ${longDate(d.donation_date)}${d.donation_time ? ` at ${shortTime(d.donation_time)}` : ''}`,
            ...(where ? [`Where: ${where}`] : []),
            ...(d.bank_phone ? [`Phone: ${d.bank_phone}`] : []),
            'Before you come: sleep well, eat a meal, drink plenty of water, and avoid alcohol for 24 hours. ' +
            'Bring a photo ID. The bank will check your weight, haemoglobin and blood pressure first.'
        ],
        link: { label: 'See my requests', path: '/donor/dashboard' }
    });
});

const donationCompleted = safely(async (donationId) => {
    const d = await donationDetails(donationId);
    if (!d) return;
    const next = await nextEligibleDate(d.donor_id);
    send({
        to: d.donor_email, name: d.donor_name,
        subject: 'Thank you for donating blood',
        lines: [
            `Thank you for donating blood at ${d.bank_name} today. Your donation can help save up to three lives.`,
            'Rest for the day, drink extra water, and avoid heavy exercise for 24 hours.',
            ...(next ? [`You can donate again from ${longDate(next)}.`] : [])
        ],
        link: { label: 'See my donations', path: '/donor/dashboard' }
    });
});

const donationDeferred = safely(async (donationId) => {
    const d = await donationDetails(donationId);
    if (!d) return;
    send({
        to: d.donor_email, name: d.donor_name,
        subject: `Your donation at ${d.bank_name} was deferred`,
        lines: [
            `${d.bank_name} could not take your donation this time.`,
            `Reason: ${d.deferral_reason}`,
            'This is usually temporary. You can ask to donate again when it no longer applies. Thank you for coming forward.'
        ],
        link: { label: 'Open dashboard', path: '/donor/dashboard' }
    });
});

module.exports = {
    bankDecided, campDecided,
    donationRequested, donationScheduled, donationCompleted, donationDeferred
};
