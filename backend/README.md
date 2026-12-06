# Blood Bank Management System: Backend (API)

The Express API behind the Blood Bank Management System. It stores donors, blood banks,
donation camps, blood stock and urgent blood requests in MySQL, handles logins for donors,
blood banks and admins, and sends emails (password resets, urgent-request alerts, stock alerts).

- **Frontend:** see [`../frontend/README.md`](../frontend/README.md)
- **Hosting:** Render (free web service), defined in [`../render.yaml`](../render.yaml)

### Live links

| What | Address | Hosted on |
|---|---|---|
| Website (frontend) | https://bloodbankmanagmentsystem.vercel.app | Vercel |
| API (backend) | https://blood-management-api.onrender.com | Render |
| API health check | https://blood-management-api.onrender.com/api/health | Render |
| Source code | https://github.com/rohitvishwakrma/BloodDonationManagment | GitHub |

The API is on Render's free plan: after about 15 minutes without traffic it sleeps, and the
first request takes up to a minute while it wakes.

---

## Tech stack

| Part | Used |
|------|------|
| Runtime | Node.js 20+ |
| Web framework | Express 5 |
| Database | MySQL 8 (via `mysql2`, connection pool) |
| Login | Passport (`passport-local`), `bcryptjs` password hashes |
| Sessions | `express-session`, stored in MySQL (`express-mysql-session`) |
| Email | Nodemailer (any SMTP server) |
| Tests | Node's built-in test runner (`node --test`) |

---

## Folder structure

```
backend/
├── index.js            Starts the server: runs migrations, listens on PORT, starts stock checks
├── app.js              The Express app: CORS, sessions, Passport, routes (no listen, so tests can load it)
├── schema.sql          All tables (CREATE TABLE IF NOT EXISTS)
├── config/
│   ├── db.js           MySQL pool (DB_* or Railway MYSQL* variables, optional TLS)
│   ├── passport.js     Login strategies for donor, bank and admin
│   └── constants.js    Shared constants (blood groups, etc.)
├── middleware/
│   ├── auth.js         isDonor / isBank / isAdmin guards
│   ├── loginLimiter.js Blocks repeated failed logins (15-minute window)
│   ├── validation.js   Request body checks
│   └── errorHandler.js Last-resort JSON error handler
├── models/             SQL for each area (donor, bank, admin, camp, donation, stock, request, stats …)
├── routes/             One router per area (see "API" below)
├── utils/
│   ├── migrate.js      Adds columns introduced after the first release, at startup
│   ├── mailer.js       SMTP email (prints to console when SMTP is not set)
│   ├── notify.js       Emails to donors about urgent requests
│   ├── stockAlerts.js  Expires old units; low-stock / expiry emails to banks
│   ├── passwordReset.js, donorRules.js, helpers.js, serverError.js
├── scripts/
│   ├── db-init.js      npm run db:init     – create the database and tables
│   └── create-admin.js npm run admin:create – create the first admin account
└── test/               API tests (*.test.js)
```

---

## Getting started (local)

### 1. Requirements
- Node.js 20 or newer
- A MySQL 8 server you can create a database on

### 2. Install
```bash
cd backend
npm install
```

### 3. Configure
Create `backend/.env` (it is git-ignored):

```env
PORT=3000
NODE_ENV=development

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=blood_bank

SESSION_SECRET=any-long-random-string
CORS_ORIGIN=http://localhost:5173
FRONTEND_URL=http://localhost:5173

# Optional: email. Without SMTP_HOST, emails are printed in this console instead.
# SMTP_HOST=smtp.gmail.com
# SMTP_PORT=587
# SMTP_USER=you@gmail.com
# SMTP_PASS=your-app-password
# MAIL_FROM="Blood Bank <no-reply@example.com>"
```

### 4. Create the database and the first admin
```bash
npm run db:init        # creates DB_NAME and every table from schema.sql
npm run admin:create   # asks for username, email and password
```

### 5. Run
```bash
npm run dev            # with auto-restart (nodemon)
# or
npm start
```
The API is now at http://localhost:3000. Check it with http://localhost:3000/api/health.

---

## Environment variables

| Variable | Required | Purpose |
|----------|----------|---------|
| `PORT` | no (3000) | Port to listen on (Render sets it) |
| `NODE_ENV` | no | `production` turns on secure cookies and requires `SESSION_SECRET` |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | yes | MySQL connection. Railway's `MYSQLHOST`, `MYSQLPORT`, … also work |
| `DB_SSL` | no | `true` to connect over TLS (needed by hosted MySQL such as Aiven / TiDB) |
| `DB_SSL_CA` | no | The provider's CA certificate (PEM text) when it is not publicly signed |
| `SESSION_SECRET` | yes in production | Signs the login cookie |
| `COOKIE_SAMESITE` | no (`lax`) | Set `none` when the frontend is on another site (Vercel + Render) |
| `CORS_ORIGIN` | yes | Frontend address(es) allowed to call the API, comma separated |
| `FRONTEND_URL` | yes | Used in links inside emails (password reset, etc.) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | no | Outgoing email |
| `ALLOW_TEST_DB` | no | `1` lets the tests run against a hosted database (they write test data) |
| `TEST_VERBOSE` | no | `1` shows route logs while testing |

---

## How it works

- **Startup** (`index.js`): runs `utils/migrate.js` to add any missing columns, then starts listening.
  If migrations fail the server still starts, so the error shows in the logs instead of a crash loop.
  It then starts the periodic stock checks (expired units, low-stock and expiry emails).
- **Logins:** donors, blood-bank staff and admins each have their own Passport strategy. A successful
  login creates a session stored in the `sessions` table; the browser keeps only a cookie.
  Repeated failed logins are blocked for a while by `loginLimiter.js`.
- **Approvals:** new blood banks, donation camps and urgent blood requests wait for an admin to approve them.
  Once an urgent request is approved, matching donors nearby who opted in get an email.
- **Health check:** `/api/health` is answered before the session store, so it works even if the database is down.

---

## API

All addresses start with `/api`. 🔒 = needs a login of that type.

### Auth – `/api/auth`, `/api/current-user`, `/api/logout`
| Method | Path | What it does |
|--------|------|--------------|
| GET | `/api/current-user` | The logged-in user, if any |
| POST | `/api/logout` | Log out |
| POST | `/api/auth/forgot-password` | Email a reset link (donor or bank) |
| GET | `/api/auth/reset-password/:token` | Check a reset link |
| POST | `/api/auth/reset-password` | Set the new password |

### Donor – `/api/donor`
| Method | Path | What it does |
|--------|------|--------------|
| POST | `/signup`, `/login` | Register / log in |
| GET | `/dashboard` 🔒 | Donor's dashboard data |
| PUT | `/profile/:id` 🔒 | Update profile |
| PUT | `/alerts` 🔒 | Turn urgent-request emails on or off |
| POST | `/banks/search` 🔒 | Find blood banks near the donor |
| POST | `/donation-request` 🔒 | Ask a bank for a donation slot |
| DELETE | `/donation-request/:donor_id` 🔒 | Cancel that request |
| GET | `/donation-history` 🔒 | Past donations |

### Blood bank – `/api/bank`
| Method | Path | What it does |
|--------|------|--------------|
| POST | `/check-email`, `/register`, `/login` | Registration (step 1 email check) and login |
| GET | `/dashboard` 🔒 | Bank's dashboard data |
| PUT | `/profile/:bank_id` 🔒 | Update bank details |
| POST | `/change-password` 🔒 | Change password |
| POST | `/donation/approve/:donation_id` 🔒 | Approve a donor's request |
| POST | `/donation/complete/:donation_id/:bank_id/:donor_id` 🔒 | Record a completed donation |
| POST | `/donation/defer/:donation_id` 🔒 | Defer a donor |
| GET | `/stock`, `/inventory`, `/donations` 🔒 | Stock, inventory and donation lists |
| POST | `/units/:id/:action` 🔒 | Act on a blood unit (e.g. issue, discard) |
| POST | `/stock/:group/untracked` 🔒 | Adjust untracked stock |
| PUT | `/stock-settings` 🔒 | Low-stock thresholds |

### Admin – `/api/admin`
| Method | Path | What it does |
|--------|------|--------------|
| POST | `/login` | Log in |
| POST | `/signup` 🔒 | Add another admin (only a logged-in admin) |
| GET | `/dashboard`, `/banks`, `/camps`, `/requests` 🔒 | Lists to review |
| POST | `/acceptBloodBank/:bank_id`, `/rejectBloodBank/:bank_id` 🔒 | Approve / reject a bank |
| POST | `/resetBankPassword/:bank_id` 🔒 | Reset a bank's password |
| POST | `/acceptCamp/:camp_id`, `/rejectCamp/:camp_id` 🔒 | Approve / reject a camp |
| POST | `/requests/:id/approve`, `/reject`, `/close` 🔒 | Manage urgent requests |

### Public
| Method | Path | What it does |
|--------|------|--------------|
| GET | `/api/health` | Server is up |
| GET | `/api/stats` | Totals for the About page |
| GET | `/api/availability/states`, `/districts/:state`, `/blood-groups` | Lists for search forms |
| POST | `/api/availability/search` | Blood stock at banks in an area |
| POST | `/api/camp/register`, `/api/camp/search` | Register / find donation camps |
| GET | `/api/camp/camps`, `/api/camp/accepted-camps` | Camp lists |
| GET / POST | `/api/requests` | List approved urgent requests / submit a new one |

---

## Tests

The tests start the app on a spare port and **write test data to the database in `.env`**,
so point them at a local database:

```bash
npm test
```

They refuse to run against a production or Railway database unless `ALLOW_TEST_DB=1` is set.
Browser tests for every page live in [`../e2e`](../e2e) (Playwright: `cd e2e && npm test`).

---

## Deploying on Render

The repo's [`render.yaml`](../render.yaml) is a Render Blueprint for this API only:

- builds `backend/` with `npm ci --omit=dev`, starts with `npm start`
- health check: `/api/health`
- auto-deploys on every push to `main`

On first deploy Render asks for the `sync: false` variables: the `DB_*` details of your hosted MySQL,
`DB_SSL_CA` if needed, `FRONTEND_URL` and `CORS_ORIGIN`
(both `https://bloodbankmanagmentsystem.vercel.app`), and the SMTP settings.
`COOKIE_SAMESITE=none` is already set because the frontend is on a different site (Vercel).

To redeploy by hand: Render dashboard → **blood-management-api** → **Manual Deploy → Deploy latest commit**.

### Troubleshooting
- **Every request hangs / pages stay on "Loading…"** – the service is asleep, stopped or failing.
  A free Render service sleeps after 15 minutes idle and takes about a minute to wake.
  If it never answers, check the service's **Events** and **Logs** in Render, and that it is not suspended.
- **`Migration failed` or database errors in the logs** – check the `DB_*` variables, `DB_SSL`/`DB_SSL_CA`,
  and that the MySQL server is running and allows connections from Render.
- **Logged in but the next request says not logged in** – `COOKIE_SAMESITE` must be `none` and
  `CORS_ORIGIN` must exactly match the frontend address (no trailing slash).
