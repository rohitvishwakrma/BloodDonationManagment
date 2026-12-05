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

// ---------- Urgent blood requests ----------

const requestSummary = (r) => `${r.units} unit${r.units === 1 ? '' : 's'} of ${r.blood_group} blood at ${r.hospital}, ${r.district}, needed by ${longDate(r.needed_by)}`;

// Someone posted a request: tell them it's waiting, and tell the admins
const requestReceived = safely(async (request) => {
    send({
        to: request.contact_email, name: request.contact_name,
        subject: `We received your request for ${request.blood_group} blood`,
        lines: [
            `We received your request: ${requestSummary(request)}.`,
            'An admin checks every request before it is shown on the website and sent to donors. ' +
            "We'll email you as soon as that happens. If the need is immediate, please also contact nearby blood banks directly."
        ],
        link: { label: 'Search blood stock at banks', path: '/availability' }
    });
    const [admins] = await db.query('SELECT username, email FROM admin WHERE email IS NOT NULL');
    for (const admin of admins) {
        send({
            to: admin.email, name: admin.username,
            subject: `Urgent request waiting for approval: ${request.blood_group} in ${request.district}`,
            lines: [
                `A new request is waiting for approval: ${requestSummary(request)}.`,
                `Posted by ${request.contact_name}, ${request.contact_phone}.`
            ],
            link: { label: 'Review it', path: '/admin/dashboard' }
        });
    }
});

// The admin approved it: email matching donors one after another, in the
// background, then tell the requester how many were told.
const requestApproved = (request, donors) => {
    const contact = `${request.contact_name}, ${request.contact_phone}`;
    (async () => {
        for (const donor of donors) {
            const name = escapeHtml(donor.name);
            await sendMail({
                to: donor.email,
                subject: `Urgent: ${request.blood_group} blood needed in ${request.district}`,
                text: [
                    `Hello ${donor.name},`, '',
                    `A patient near you needs blood: ${requestSummary(request)}.`,
                    `Your blood group (${donor.bloodgroup}) can help.`,
                    ...(request.note ? [`Note: ${request.note}`] : []),
                    `If you can donate, please call ${contact}.`, '',
                    `See all urgent requests: ${frontendUrl()}/urgent`, '',
                    "You get these emails because you're a registered donor nearby. " +
                    'To stop them, untick "Email me about urgent requests" in your donor profile.',
                    '', '— Blood Bank Management'
                ].join('\n'),
                html:
                    `<p>Hello ${name},</p>` +
                    `<p><strong>A patient near you needs blood:</strong> ${escapeHtml(requestSummary(request))}.</p>` +
                    `<p>Your blood group (${escapeHtml(donor.bloodgroup)}) can help.</p>` +
                    (request.note ? `<p>Note: ${escapeHtml(request.note)}</p>` : '') +
                    `<p>If you can donate, please call <strong>${escapeHtml(contact)}</strong>.</p>` +
                    `<p><a href="${escapeHtml(frontendUrl())}/urgent" style="display:inline-block;background:#BF222B;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">See all urgent requests</a></p>` +
                    '<p style="color:#888;font-size:12px">You get these emails because you\'re a registered donor nearby. ' +
                    'To stop them, untick "Email me about urgent requests" in your donor profile.</p>'
            });
        }
    })().catch((err) => console.error('Urgent request emails failed:', err.message));

    send({
        to: request.contact_email, name: request.contact_name,
        subject: `Your request for ${request.blood_group} blood is live`,
        lines: [
            `Your request is approved and now shown on the website: ${requestSummary(request)}.`,
            donors.length
                ? `We emailed ${donors.length} registered donor${donors.length === 1 ? '' : 's'} nearby whose blood group can help. They will call you on ${request.contact_phone} if they can donate.`
                : `We found no registered donors nearby to email right now, but donors visiting the website will see it. Please also contact nearby blood banks.`
        ],
        link: { label: 'See urgent requests', path: '/urgent' }
    });
};

const requestRejected = safely(async (request) => {
    send({
        to: request.contact_email, name: request.contact_name,
        subject: `Your request for ${request.blood_group} blood was not approved`,
        lines: [
            `The admin did not approve your request: ${requestSummary(request)}.`,
            'If you still need blood, please contact nearby blood banks, or contact us.'
        ],
        link: { label: 'Search blood stock at banks', path: '/availability' }
    });
});

// ---------- Blood stock ----------

// low: [{ bloodgroup, quantity }], expiring: [{ blood_group, expiry_date }],
// expired: [{ blood_group, count }]
const stockAlert = safely(async (bankId, { low, expiring, expired, lowStockUnits }) => {
    const [[bank]] = await db.query('SELECT Blood_Bank_Name, Person_Name, Email FROM bank WHERE bank_id = ?', [bankId]);
    if (!bank) return;

    const lines = [];
    if (expired.length) {
        const total = expired.reduce((n, e) => n + e.count, 0);
        lines.push(`${total} unit${total === 1 ? '' : 's'} passed the expiry date and ${total === 1 ? 'was' : 'were'} taken out of your stock: ` +
            expired.map((e) => `${e.blood_group} × ${e.count}`).join(', ') + '. Please discard them.');
    }
    if (expiring.length) {
        const byDay = new Map();
        for (const u of expiring) {
            const day = longDate(u.expiry_date);
            byDay.set(day, [...(byDay.get(day) || []), u.blood_group]);
        }
        lines.push(`${expiring.length} unit${expiring.length === 1 ? '' : 's'} expire soon: ` +
            [...byDay].map(([day, groups]) => `${groups.join(', ')} on ${day}`).join('; ') + '. Use them first.');
    }
    if (low.length) {
        lines.push(`Running low (fewer than ${lowStockUnits} units): ` +
            low.map((l) => `${l.bloodgroup} (${l.quantity})`).join(', ') + '. Consider holding a donation drive.');
    }

    const subject = [
        expired.length && 'units expired',
        expiring.length && 'units expiring soon',
        low.length && `low stock of ${low.map((l) => l.bloodgroup).join(', ')}`
    ].filter(Boolean).join(', ');

    send({
        to: bank.Email, name: bank.Person_Name || bank.Blood_Bank_Name,
        subject: `${bank.Blood_Bank_Name}: ${subject}`,
        lines,
        link: { label: 'Open blood stock', path: '/bank/dashboard' }
    });
});

module.exports = {
    stockAlert,
    bankDecided, campDecided,
    donationRequested, donationScheduled, donationCompleted, donationDeferred,
    requestReceived, requestApproved, requestRejected
};
