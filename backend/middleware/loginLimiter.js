// Limits password guessing on login (and change-password) routes.
//
// Counts failed attempts in a 15-minute window, both per IP + account and per
// IP alone. A successful login clears that account's count. Kept in memory: it
// resets when the server restarts, which is fine for a single Railway instance.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_ACCOUNT = 10;   // wrong passwords for one account from one IP
const MAX_PER_IP = 50;        // wrong passwords for any accounts from one IP

const failures = new Map();   // key -> { count, resetAt }

const current = (key, now) => {
    const entry = failures.get(key);
    if (!entry || entry.resetAt <= now) return null;
    return entry;
};

const addFailure = (key, now) => {
    const entry = current(key, now) || { count: 0, resetAt: now + WINDOW_MS };
    entry.count += 1;
    failures.set(key, entry);
};

// Drop expired entries now and then so the map cannot grow forever
setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of failures) if (entry.resetAt <= now) failures.delete(key);
}, WINDOW_MS).unref();

// accountOf(req) names the account being tried, e.g. the username in the body
const loginLimiter = (accountOf = (req) => req.body?.username || req.body?.email) => (req, res, next) => {
    const now = Date.now();
    const ip = req.ip;
    const account = String(accountOf(req) || '').trim().toLowerCase();
    const accountKey = `acct:${ip}:${account}`;
    const ipKey = `ip:${ip}`;

    const blocked = [current(accountKey, now), current(ipKey, now)]
        .find((e, i) => e && e.count >= (i === 0 ? MAX_PER_ACCOUNT : MAX_PER_IP));
    if (blocked) {
        const minutes = Math.ceil((blocked.resetAt - now) / 60000);
        res.set('Retry-After', String(Math.ceil((blocked.resetAt - now) / 1000)));
        return res.status(429).json({
            success: false,
            message: `Too many failed attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`
        });
    }

    // Count the attempt once the route has answered: wrong password = failure
    res.on('finish', () => {
        if (res.statusCode === 401 || res.statusCode === 400) {
            addFailure(accountKey, Date.now());
            addFailure(ipKey, Date.now());
        } else if (res.statusCode < 300) {
            failures.delete(accountKey);
        }
    });
    next();
};

module.exports = { loginLimiter };
