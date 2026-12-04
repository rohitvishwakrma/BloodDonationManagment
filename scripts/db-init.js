// Creates the database (if allowed) and all tables from schema.sql.
// Usage: npm run db:init   (reads DB_* or Railway MYSQL* env vars)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

(async () => {
    const database = process.env.DB_NAME || process.env.MYSQLDATABASE;
    const conn = await mysql.createConnection({
        host: process.env.DB_HOST || process.env.MYSQLHOST,
        port: Number(process.env.DB_PORT || process.env.MYSQLPORT || 3306),
        user: process.env.DB_USER || process.env.MYSQLUSER,
        password: process.env.DB_PASSWORD || process.env.MYSQLPASSWORD,
        multipleStatements: true
    });
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\``);
    await conn.query(`USE \`${database}\``);
    await conn.query(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'));
    const [tables] = await conn.query('SHOW TABLES');
    console.log(`Database "${database}" ready with ${tables.length} tables.`);
    await conn.end();
})().catch((err) => {
    console.error('db:init failed:', err.message);
    process.exit(1);
});
