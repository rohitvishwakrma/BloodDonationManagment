// Direct access to the backend's database, for seeding and cleaning up.
// Uses the backend's own config (backend/.env) and refuses anything but a
// local database, because the tests write and delete data.
const path = require('path');

const backend = path.resolve(__dirname, '../../backend');
require(path.join(backend, 'node_modules/dotenv')).config({ path: path.join(backend, '.env'), quiet: true });

const host = process.env.DB_HOST || '';
if (process.env.ALLOW_TEST_DB !== '1' && !/^(localhost|127\.0\.0\.1|::1)$/i.test(host)) {
    throw new Error(
        `Refusing to run browser tests against database host "${host}": they write test data. ` +
        'Point backend/.env at a local database, or set ALLOW_TEST_DB=1 if you are sure.');
}

const db = require(path.join(backend, 'config/db'));
const { addAdmin } = require(path.join(backend, 'models/adminModel'));

module.exports = { db, addAdmin, backend };
