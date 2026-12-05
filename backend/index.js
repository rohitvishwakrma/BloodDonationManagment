// Starts the API server (npm start). The app itself is set up in app.js.
const app = require('./app');
const { runMigrations } = require('./utils/migrate');
const { startStockChecks } = require('./utils/stockAlerts');

const PORT = process.env.PORT || 3000;

// Bring the database up to date before taking requests. If that fails the
// server still starts, so the error shows in the logs instead of a crash loop.
runMigrations()
    .catch((err) => console.error('Migration failed:', err.message))
    .finally(() => {
        app.listen(PORT, () => {
            console.log(` Server running on http://localhost:${PORT}`);
            console.log(` API is ready for React frontend`);
        });
        // Expired units out of stock, and low-stock / expiry emails to banks
        startStockChecks();
    });
