// End-to-end tests for every page of the Blood Bank app, run in a real browser.
//
// They start their own copy of the backend (port 3100) and frontend (port 5180)
// against the LOCAL database in backend/.env, so they never touch the live
// site. Test data is named pw-<name>-<run>@example.invalid and deleted at the
// end (see support/global-teardown.js).
//
//   npm test            run everything, then open the HTML report with:
//   npm run report
const { defineConfig, devices } = require('@playwright/test');

const API_PORT = 3100;
const WEB_PORT = 5180;

module.exports = defineConfig({
    testDir: './tests',
    // Tests share one database and one admin dashboard: run them one at a time
    fullyParallel: false,
    workers: 1,
    retries: 0,
    timeout: 30_000,
    expect: { timeout: 7_000 },
    reporter: [
        ['list'],
        ['html', { outputFolder: 'playwright-report', open: 'never' }],
        ['json', { outputFile: 'playwright-report/results.json' }]
    ],
    globalSetup: require.resolve('./support/global-setup'),
    globalTeardown: require.resolve('./support/global-teardown'),
    use: {
        baseURL: `http://localhost:${WEB_PORT}`,
        trace: 'retain-on-failure',
        screenshot: 'on',
        video: 'retain-on-failure',
        viewport: { width: 1366, height: 900 }
    },
    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } }
    ],
    webServer: [
        {
            command: 'node index.js',
            cwd: '../backend',
            url: `http://localhost:${API_PORT}/api/availability/states`,
            reuseExistingServer: false,
            timeout: 60_000,
            env: {
                PORT: String(API_PORT),
                NODE_ENV: 'development',
                CORS_ORIGIN: `http://localhost:${WEB_PORT}`,
                FRONTEND_URL: `http://localhost:${WEB_PORT}`,
                // Never send real email from tests
                SMTP_HOST: ''
            }
        },
        {
            command: `npx vite --port ${WEB_PORT} --strictPort`,
            cwd: '../frontend',
            url: `http://localhost:${WEB_PORT}`,
            reuseExistingServer: false,
            timeout: 60_000,
            env: { VITE_API_URL: `http://localhost:${API_PORT}` }
        }
    ]
});

module.exports.API_URL = `http://localhost:${API_PORT}`;
