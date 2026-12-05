const mysql = require('mysql2');
require('dotenv').config();

// Works with local DB_* vars or Railway's MySQL plugin vars (MYSQL*)
const pool = mysql.createPool({
    host: process.env.DB_HOST || process.env.MYSQLHOST,
    port: Number(process.env.DB_PORT || process.env.MYSQLPORT || 3306),
    user: process.env.DB_USER || process.env.MYSQLUSER,
    password: process.env.DB_PASSWORD || process.env.MYSQLPASSWORD,
    database: process.env.DB_NAME || process.env.MYSQLDATABASE,
    // Hosted MySQL (Aiven, TiDB Cloud, ...) requires TLS. DB_SSL=true turns it
    // on; DB_SSL_CA holds the provider's CA certificate (PEM) when it is not
    // signed by a public authority, as with Aiven.
    ssl: process.env.DB_SSL === 'true'
        ? { rejectUnauthorized: true, ...(process.env.DB_SSL_CA && { ca: process.env.DB_SSL_CA }) }
        : undefined,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

const promisePool = pool.promise();
// Callback-style pool, used by the session store
promisePool.pool = pool;

module.exports = promisePool;
