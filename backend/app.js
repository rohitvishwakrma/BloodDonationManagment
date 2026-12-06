// The Express app: middleware and routes, without starting a server.
// index.js starts it; the tests in test/ start it on a spare port.
require('dotenv').config();
const express = require('express');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const passport = require('passport');
const flash = require('connect-flash');
const path = require('path');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();

// Database
const db = require('./config/db');
// Routes
const adminRoutes = require('./routes/adminRoutes');
const donorRoutes = require('./routes/donorRoutes');
const bankRoutes = require('./routes/bankRoutes');
const campRoutes = require('./routes/campRoutes');
const availabilityRoutes = require('./routes/availabilityRoutes');
const authRoutes = require('./routes/authRoutes');
const requestRoutes = require('./routes/requestRoutes');

const isProd = process.env.NODE_ENV === 'production';
if (isProd && !process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET must be set in production');
}
// Railway (and most hosts) terminate HTTPS at a proxy
app.set('trust proxy', 1);

// Middleware
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',').map(s => s.trim());
app.use(cors({ origin: allowedOrigins, credentials: true }));

// Health check, before the session store so it answers even if the database is down
app.get('/api/health', (req, res) => {
    res.json({ message: 'Blood Bank API is running', status: 'success' });
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(flash());

// Session cookie. Default 'lax' works when the frontend is served from the same
// site as this API. If the frontend is deployed on a different site (e.g. its
// own Vercel/Netlify domain), set COOKIE_SAMESITE=none so the browser sends the
// login cookie on its requests here. 'none' requires HTTPS, so it forces secure.
const cookieSameSite = (process.env.COOKIE_SAMESITE || 'lax').toLowerCase();
if (!['lax', 'strict', 'none'].includes(cookieSameSite)) {
    throw new Error('COOKIE_SAMESITE must be lax, strict or none');
}

// Session (the store is kept on app.locals so tests can close its cleanup timer)
const sessionStore = new MySQLStore({}, db.pool);
app.locals.sessionStore = sessionStore;
app.use(session({
    secret: process.env.SESSION_SECRET || 'dev-only-secret',
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 24 * 60 * 60 * 1000,
        httpOnly: true,
        secure: isProd || cookieSameSite === 'none',
        sameSite: cookieSameSite
    }
}));

// Passport
app.use(passport.initialize());
app.use(passport.session());
require('./config/passport');

app.use((req, res, next) => {
    res.locals.message = req.flash('message');
    res.locals.user = req.user || null;
    next();
});

// ============ API (JSON only, everything under /api) ============
// Page addresses (/bank/login, /admin/dashboard, ...) belong to the React app,
// so every API address starts with /api and the two never clash.

// TEMPORARY: the frontend deployed before this change still calls /bank/...,
// /admin/... etc. without /api. Until both Vercel and Railway run this version,
// treat those calls as /api/... - but only API calls (axios asks for JSON),
// never a browser loading a page, which asks for HTML.
// Remove this block once the new frontend is live everywhere.
const LEGACY_API_PREFIXES = ['/admin/', '/donor/', '/bank/', '/camp/', '/availability/'];
app.use((req, res, next) => {
    const wantsPage = req.method === 'GET' && (req.headers.accept || '').includes('text/html');
    if (!wantsPage && LEGACY_API_PREFIXES.some((p) => req.path.startsWith(p))) {
        req.url = '/api' + req.url;
    }
    next();
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/donor', donorRoutes);
app.use('/api/bank', bankRoutes);
app.use('/api/camp', campRoutes);
app.use('/api/availability', availabilityRoutes);
app.use('/api/requests', requestRoutes);

// Public totals for the About page (counts only, no personal data)
const { getPublicStats } = require('./models/statsModel');
const { serverError } = require('./utils/serverError');
app.get('/api/stats', async (req, res) => {
    try {
        res.json({ success: true, stats: await getPublicStats() });
    } catch (err) {
        serverError(res, err);
    }
});

// API Routes
app.get('/api/current-user', (req, res) => {
    if (req.user) {
        const { password, ...user } = req.user;
        res.json({ success: true, user });
    } else {
        res.json({ success: false, user: null });
    }
});

app.post('/api/logout', (req, res) => {
    req.logout((err) => {
        if (err) return res.status(500).json({ success: false });
        res.json({ success: true });
    });
});

// Any other /api address does not exist
app.use('/api', (req, res) => {
    res.status(404).json({ success: false, message: 'Not found' });
});

// When the backend also serves the built React app (frontend/dist, e.g. a
// single-service deploy), every page address gets index.html and React shows
// the page. On Railway with the frontend on Vercel there is no dist, so this
// just answers with the API status.
const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(frontendDist));
app.get(/.*/, (req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'), (err) => {
        if (err) res.json({ message: 'Blood Bank API is running', status: 'success' });
    });
});

// Errors no route caught: log them, answer with a plain message
app.use(require('./middleware/errorHandler'));

module.exports = app;
