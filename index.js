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

// Session
app.use(session({
    secret: process.env.SESSION_SECRET || 'dev-only-secret',
    store: new MySQLStore({}, db.pool),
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

// ============ API ROUTES ONLY (No EJS) ============
app.use('/api/auth', authRoutes);

// For React - Serve JSON responses only
app.use('/admin', adminRoutes);
app.use('/donor', donorRoutes);
app.use('/bank', bankRoutes);
app.use('/camp', campRoutes);
app.use('/availability', availabilityRoutes);

// Health check
app.get('/api/health', (req, res) => {
    res.json({ message: 'Blood Bank API is running', status: 'success' });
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

// Serve the built React app (frontend/dist) from the same origin
const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(frontendDist));
app.get('/', (req, res, next) => {
    res.sendFile(path.join(frontendDist, 'index.html'), (err) => {
        if (err) res.json({ message: 'Blood Bank API is running', status: 'success' });
    });
});

const PORT = process.env.PORT || 3000;
const { runMigrations } = require('./utils/migrate');

// Bring the database up to date before taking requests. If that fails the
// server still starts, so the error shows in the logs instead of a crash loop.
runMigrations()
    .catch((err) => console.error('Migration failed:', err.message))
    .finally(() => {
        app.listen(PORT, () => {
            console.log(` Server running on http://localhost:${PORT}`);
            console.log(` API is ready for React frontend`);
        });
    });