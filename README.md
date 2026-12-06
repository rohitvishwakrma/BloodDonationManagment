# Rakt Daan: Blood Bank Management System

A website that connects blood donors, blood banks and people who urgently need blood.
Donors register and book donations, blood banks manage their stock and donors, admins approve
banks, camps and urgent requests, and anyone can look up blood availability or ask for blood.

This file is the overview. Each part has its own detailed README:

- **Backend (API):** [`backend/README.md`](backend/README.md): every endpoint, environment variable and the database
- **Frontend (website):** [`frontend/README.md`](frontend/README.md): every page, folder and the build

---

## Live links

| What | Address | Hosted on |
|---|---|---|
| Website (frontend) | https://bloodbankmanagmentsystem.vercel.app | Vercel |
| API (backend) | https://blood-management-api.onrender.com | Render |
| API health check | https://blood-management-api.onrender.com/api/health | Render |
| Source code | https://github.com/rohitvishwakrma/BloodDonationManagment | GitHub |

The API is on Render's free plan: after about 15 minutes without traffic it sleeps, and the
first request takes up to a minute while it wakes.

> **Status (7 Dec 2026):** the website is live, but the backend is **not deployed**. The Render
> account has no `blood-management-api` service, so login, search and dashboards do not work on
> the live site. See [Deploying the backend on Render](#deploying-the-backend-on-render).

---

## What it does

| Who | Can do |
|-----|--------|
| **Anyone** | See blood stock at banks by state and district, find and register donation camps, ask for blood for a patient (urgent request), read About / FAQs / Contact |
| **Donors** | Sign up, log in, edit profile, find nearby banks, book and cancel a donation, see donation history, turn urgent-request emails on or off, reset a forgotten password |
| **Blood banks** | Register (2 steps, then wait for admin approval), approve / complete / defer donor requests, manage stock and blood units, set low-stock thresholds, change password |
| **Admins** | Approve or reject blood banks, donation camps and urgent requests, reset a bank's password, add other admins |

Automatic jobs on the backend:
- Approved urgent requests email matching donors nearby who opted in.
- Expired blood units are taken out of stock, and banks get low-stock and expiry emails.

---

## How it fits together

```
 Browser
    │
    ▼
 Frontend: React + Vite            https://bloodbankmanagmentsystem.vercel.app   (Vercel)
    │   calls /api/... with the login cookie (VITE_API_URL)
    ▼
 Backend: Node.js + Express        https://blood-management-api.onrender.com     (Render)
    │   sessions, data
    ▼
 MySQL 8 (hosted, over TLS)        any provider: Aiven, TiDB Cloud, Railway …
    │
 SMTP server (optional)            password resets, urgent-request and stock emails
```

The frontend and backend are on different sites, so the backend uses `COOKIE_SAMESITE=none` and
lists the Vercel address in `CORS_ORIGIN`. Locally, Vite forwards `/api` to the backend, so no
extra setup is needed.

---

## Tech stack

| Part | Used |
|------|------|
| Frontend | React 19, Vite 8, React Router 7, Axios, Remix Icon, ESLint 9 |
| Backend | Node.js 20+, Express 5, Passport (local), bcryptjs, express-session, Nodemailer |
| Database | MySQL 8 (`mysql2`); login sessions are stored in MySQL too |
| Tests | Node's test runner (API), Playwright (browser, every page) |
| Hosting | Vercel (frontend), Render free web service (backend) |

---

## Repository layout

```
BLoodManagment/
├── README.md          This file
├── render.yaml        Render Blueprint for the backend
├── package.json       Root scripts: build both parts, start the backend
├── backend/           Express API          → backend/README.md
│   ├── index.js       Starts the server (migrations, listen, stock checks)
│   ├── app.js         Express app: CORS, sessions, Passport, routes
│   ├── schema.sql     All tables
│   ├── config/  middleware/  models/  routes/  utils/  scripts/
│   └── test/          API tests
├── frontend/          React website        → frontend/README.md
│   ├── vite.config.js vercel.json
│   └── src/           pages, components, services/api.js, context
└── e2e/               Playwright browser tests (one file per area)
```

**Database tables:** `admin`, `donor`, `bank`, `bank_admin`, `blood_camp`, `donation`,
`donation_history`, `inventory`, `password_reset`, `blood_request`, plus `sessions` (created by the session store).

---

## Run it locally

You need **Node.js 20+** and a **MySQL 8** server.

**1. Backend** (http://localhost:3000)
```bash
cd backend
npm install
# create backend/.env: see backend/README.md → "Configure"
npm run db:init        # create the database and tables
npm run admin:create   # create the first admin account
npm run dev
```
Check it: http://localhost:3000/api/health

**2. Frontend** (http://localhost:5173), in a second terminal
```bash
cd frontend
npm install
npm run dev
```

Admin login is at http://localhost:5173/admin/login with the account you just created.

---

## Environment variables (summary)

**Backend** (`backend/.env` locally, the Environment tab on Render):

| Variable | Needed | What for |
|----------|--------|----------|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | yes | MySQL connection |
| `DB_SSL`, `DB_SSL_CA` | hosted MySQL | TLS, and the provider's CA certificate if needed |
| `SESSION_SECRET` | production | Signs the login cookie |
| `NODE_ENV` | production | `production` |
| `COOKIE_SAMESITE` | production | `none` (frontend and backend on different sites) |
| `CORS_ORIGIN`, `FRONTEND_URL` | yes | The frontend's address |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | optional | Email; without it emails are printed to the console |
| `PORT` | no | Defaults to 3000; Render sets it |

**Frontend** (Vercel only):

| Variable | What for |
|----------|----------|
| `VITE_API_URL` | Backend address, `https://blood-management-api.onrender.com`. Leave empty locally. Redeploy after changing it. |

Full tables: [`backend/README.md`](backend/README.md#environment-variables) and [`frontend/README.md`](frontend/README.md#environment-variables).

---

## Tests

```bash
cd backend && npm test        # API tests; they write to the database in backend/.env, so use a local one

cd e2e && npm install
npx playwright install        # first time only
npm test                      # browser tests for every page (own backend on 3100, frontend on 5180)
npm run report                # open the HTML report
```

The tests never touch the live site.

---

## Deployment

### Deploying the frontend on Vercel

The Vercel project's Root Directory is the repo root, so Git-triggered builds fail. Deploy by hand:

```bash
cd frontend
vercel --prod
```

To deploy on every push instead, set **Project Settings → General → Root Directory** to `frontend`.
Set `VITE_API_URL` in the Vercel project to the backend address.

### Deploying the backend on Render

Create a **Web Service** from this repo, either from [`render.yaml`](render.yaml) (Blueprint) or by hand with:

| Setting | Value |
|---------|-------|
| Name | `blood-management-api` (if taken, update `VITE_API_URL` on Vercel and these READMEs) |
| Branch / Root Directory | `main` / `backend` |
| Build Command | `npm ci --omit=dev` |
| Start Command | `npm start` |
| Plan | Free |
| Health Check Path | `/api/health` |
| Environment | `NODE_ENV=production`, `NODE_VERSION=20`, `DB_SSL=true`, `COOKIE_SAMESITE=none`, `CORS_ORIGIN` and `FRONTEND_URL` = `https://bloodbankmanagmentsystem.vercel.app`, a generated `SESSION_SECRET`, and the `DB_*` details of the hosted MySQL |

It then redeploys on every push to `main`. To redeploy by hand: **blood-management-api → Manual Deploy → Deploy latest commit**.

---

## Troubleshooting

| What you see | Likely cause | Fix |
|--------------|--------------|-----|
| Pages load but login, search and dashboards fail; console shows `Network Error` or a CORS error | Backend not running | Open `/api/health`. If it doesn't answer, check the service in Render (Events, Logs, suspended?) |
| `503` with header `x-render-routing: hibernate-wake-error` | Render could not wake the sleeping service | Restart or redeploy it in Render |
| First request takes about a minute | Free Render service waking up | Normal; later requests are fast |
| `Migration failed` or database errors in the Render logs | Wrong `DB_*` values, TLS settings, or database paused | Check the variables, `DB_SSL` / `DB_SSL_CA`, and that the MySQL server is running and reachable |
| Logged in, but the next page says not logged in | Cookie blocked between sites | `COOKIE_SAMESITE=none`, and `CORS_ORIGIN` exactly the Vercel address (no trailing slash) |
