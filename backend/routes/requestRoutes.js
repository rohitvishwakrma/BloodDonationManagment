// Urgent blood requests, public side: anyone can post one (an admin approves
// it before it is shown or sent to donors) and anyone can see open ones.
const express = require('express');
const router = express.Router();
const { serverError } = require('../utils/serverError');
const { checkRequest, createRequest, getRequest, listOpenRequests } = require('../models/requestModel');
const notify = require('../utils/notify');

// At most 5 requests per IP an hour: each one emails the admins. In memory,
// like the login limiter.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_IP = 5;
const posted = new Map(); // ip -> { count, resetAt }
setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of posted) if (entry.resetAt <= now) posted.delete(ip);
}, WINDOW_MS).unref();

// ============ POST A REQUEST ============
router.post('/', async (req, res) => {
    try {
        const { error, request } = checkRequest(req.body);
        if (error) {
            return res.status(400).json({ success: false, message: error });
        }

        const now = Date.now();
        let entry = posted.get(req.ip);
        if (!entry || entry.resetAt <= now) entry = { count: 0, resetAt: now + WINDOW_MS };
        if (entry.count >= MAX_PER_IP) {
            return res.status(429).json({ success: false, message: 'Too many requests from your network. Please try again in an hour, or contact us.' });
        }
        entry.count += 1;
        posted.set(req.ip, entry);

        const id = await createRequest(request);
        await notify.requestReceived(await getRequest(id));
        res.json({
            success: true,
            id,
            message: 'Request received. An admin will check it shortly; then it is shown here and sent to matching donors nearby. We will email you.'
        });
    } catch (err) {
        serverError(res, err);
    }
});

// ============ OPEN REQUESTS ============
// Patient and contact details only for logged-in users
router.get('/', async (req, res) => {
    try {
        const withContact = Boolean(req.isAuthenticated && req.isAuthenticated());
        res.json({ success: true, requests: await listOpenRequests(withContact), withContact });
    } catch (err) {
        serverError(res, err);
    }
});

module.exports = router;
