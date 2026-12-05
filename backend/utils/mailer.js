// Sends email through any SMTP service (Gmail, Brevo, Resend, ...).
//
// Set these on the server (Railway: service > Variables):
//   SMTP_HOST   e.g. smtp.gmail.com
//   SMTP_PORT   587 (default) or 465
//   SMTP_USER   the account name
//   SMTP_PASS   its password or app password
//   MAIL_FROM   e.g. "Blood Bank <no-reply@yourdomain.com>"; defaults to SMTP_USER
//
// Without SMTP_HOST, nothing is sent: in development the email is printed in
// the server console instead, so the reset flow can be tried locally.
const nodemailer = require('nodemailer');

let transport = null;
let override = null;

const isConfigured = () => Boolean(process.env.SMTP_HOST);

const getTransport = () => {
    if (!transport) {
        const port = Number(process.env.SMTP_PORT || 587);
        transport = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port,
            secure: port === 465,
            auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
        });
    }
    return transport;
};

// sendMail({ to, subject, text, html }). Resolves even if sending fails, after
// logging it: the caller's answer must not reveal whether an email went out.
const sendMail = async (message) => {
    if (override) {
        try {
            await override(message);
        } catch (err) {
            console.error('Email could not be sent:', err.message);
        }
        return;
    }
    if (!isConfigured()) {
        if (process.env.NODE_ENV === 'production') {
            console.error('Email is not set up (SMTP_HOST missing): could not send', JSON.stringify(message.subject));
        } else {
            console.log(`\n--- Email (not sent: SMTP_HOST not set) ---\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n---\n`);
        }
        return;
    }
    try {
        await getTransport().sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, ...message });
    } catch (err) {
        console.error('Email could not be sent:', err.message);
    }
};

// Tests catch email here instead of sending it. Pass null to undo.
const setMailOverride = (fn) => { override = fn; };

// Where the website lives, for links in emails: FRONTEND_URL, else the first
// allowed CORS origin (the deployed frontend), else the local dev server.
const frontendUrl = () => (
    process.env.FRONTEND_URL ||
    (process.env.CORS_ORIGIN || '').split(',')[0].trim() ||
    'http://localhost:5173'
).replace(/\/+$/, '');

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

module.exports = { sendMail, setMailOverride, frontendUrl, escapeHtml };
