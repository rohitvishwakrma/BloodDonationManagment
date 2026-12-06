# Blood Bank Management System: Frontend

The React website for the Blood Bank Management System. Donors sign up and book donations,
blood banks manage their stock and donors, admins approve banks, camps and urgent requests,
and anyone can check blood availability or ask for blood for a patient.

- **Backend API:** see [`../backend/README.md`](../backend/README.md) (hosted on Render)
- **Hosting:** Vercel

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
| UI | React 19 |
| Build tool / dev server | Vite 8 |
| Routing | React Router 7 |
| API calls | Axios (cookies sent with every call: `withCredentials`) |
| Icons | Remix Icon |
| Lint | ESLint 9 |
| Browser tests | Playwright, in [`../e2e`](../e2e) |

---

## Pages

| Address | Page | Who |
|---------|------|-----|
| `/` | Home | everyone |
| `/about`, `/faqs`, `/contact` | Information pages | everyone |
| `/availability` | Blood stock at banks, by state and district | everyone |
| `/urgent` | Urgent blood requests, and a form to request blood | everyone (contact details only when logged in) |
| `/camp/registration`, `/camp/search` | Register / find a donation camp | everyone |
| `/forgot-password`, `/reset-password` | Password reset by email | donors, banks |
| `/donor/signup`, `/donor/login` | Donor sign up / log in | donors |
| `/donor/dashboard` | Profile, book a donation, history, email alerts | logged-in donors |
| `/bank/registration`, `/bank/login` | Bank registration (2 steps) / log in | blood banks |
| `/bank/dashboard` | Donation requests, stock, inventory, profile | logged-in banks |
| `/bank/change-password` | Change password | logged-in banks |
| `/admin/login` | Admin log in | admins |
| `/admin/dashboard` | Approve banks, camps and urgent requests; add admins | logged-in admins |
| anything else | Not found | |

Dashboards are wrapped in `PrivateRoute`, which sends visitors who are not logged in (or are the
wrong type of user) to the home page. A bank that must change its password is sent to
`/bank/change-password` first.

---

## Folder structure

```
frontend/
├── index.html
├── vite.config.js        Dev server on 5173; proxies /api to the backend on 3000
├── vercel.json           Vercel build settings; every address serves index.html (React Router)
├── public/               Images and icons served as-is
└── src/
    ├── main.jsx          Entry point
    ├── App.jsx           All routes
    ├── services/api.js   Every backend call (one function per endpoint)
    ├── context/          AuthContext: who is logged in, shared with every page
    ├── hooks/useAuth.js  Hook to read AuthContext
    ├── pages/            Home, About, FAQs, Contact, UrgentRequests, password reset, NotFound
    ├── components/
    │   ├── layout/       Navbar, Header, Footer
    │   ├── common/       Alert, Dialog, Loader, PrivateRoute, BloodAvailability, ScrollToTop
    │   ├── donor/        Donor login, signup, dashboard, profile
    │   ├── bank/         Bank login, registration, dashboard, stock, profile, change password
    │   ├── admin/        Admin login, dashboard, add admin
    │   └── camp/         Camp registration, search, list
    ├── utils/            Constants, password rules, table labels
    └── styles/           global.css, theme.css
```

---

## Getting started (local)

### 1. Requirements
- Node.js 20 or newer
- The backend running on http://localhost:3000 (see [`../backend/README.md`](../backend/README.md))

### 2. Install and run
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173.

During development Vite forwards every `/api/...` call to `http://localhost:3000`, so the browser
sees one site and the login cookie just works. You do not need a `.env` file for this.

### 3. Other commands
```bash
npm run build     # production build into dist/
npm run preview   # serve the dist/ build locally
npm run lint      # ESLint
```

---

## Environment variables

| Variable | Where | Purpose |
|----------|-------|---------|
| `VITE_API_URL` | Vercel (production) | Address of the backend, e.g. `https://blood-management-api.onrender.com`. Leave it empty locally so the Vite proxy is used. |

`VITE_` variables are baked into the build, so after changing one on Vercel you must redeploy.

---

## How it talks to the backend

- Every call is in [`src/services/api.js`](src/services/api.js); pages never call Axios directly.
- Calls send the login cookie (`withCredentials: true`). The backend must list this site in
  `CORS_ORIGIN` and use `COOKIE_SAMESITE=none`, because Vercel and Render are different sites.
- Calls give up after 70 seconds. A free Render backend that has gone to sleep takes up to about a
  minute to wake, so the first visit after a quiet period can be slow; after that it is fast.
  If the backend is down, pages show an error instead of loading forever.
- On start, `AuthContext` asks `/api/current-user` who is logged in and shares it with every page.

---

## Deploying on Vercel

The Vercel project's Root Directory is the repo root, not `frontend/`, so Git-triggered builds
currently fail. Deploy by hand from this folder:

```bash
cd frontend
vercel --prod
```

To make Git pushes deploy automatically instead, set **Project Settings → General → Root Directory**
to `frontend` in Vercel.

---

## Tests

Browser tests for every page live in [`../e2e`](../e2e). They start their own backend (port 3100)
and frontend (port 5180) against your **local** database, so they never touch the live site:

```bash
cd e2e
npm install
npx playwright install   # first time only
npm test
npm run report           # open the HTML report
```
