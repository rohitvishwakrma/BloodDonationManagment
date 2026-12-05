// Fills a local database with made-up example data, so pages such as About
// have something to show while developing.
//
//   node scripts/seed-example.js           add the examples
//   node scripts/seed-example.js --remove  take them out again
//
// Every example row uses an @example.com email, which is how --remove finds
// them. Example donors get a random password nobody knows, so they can't be
// used to sign in.
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/db');

const donors = [
    ['Aarav Sharma', 28, 'Male', 'O+', 'Mumbai', '400001'],
    ['Priya Verma', 34, 'Female', 'A+', 'Pune', '411001'],
    ['Rahul Singh', 41, 'Male', 'B+', 'Delhi', '110001'],
    ['Sneha Iyer', 25, 'Female', 'AB+', 'Chennai', '600001'],
    ['Vikram Rao', 37, 'Male', 'O-', 'Bengaluru', '560001'],
    ['Ananya Das', 30, 'Female', 'B-', 'Kolkata', '700001']
];

const banks = [
    ['City Blood Bank', 'City General Hospital', 'Government', 'Maharashtra', 'Mumbai', '400001', 'accepted'],
    ['Lifeline Blood Centre', 'Lifeline Hospital', 'Private', 'Delhi', 'New Delhi', '110001', 'accepted'],
    ['Red Drop Bank', 'Sunrise Hospital', 'Charitable', 'Karnataka', 'Bengaluru', '560001', 'pending']
];

const camps = [
    ['Monsoon Blood Drive', 'Helping Hands Trust', 'Maharashtra', 'Pune', 30, 'accepted'],
    ['College Donation Day', 'Youth Red Cross', 'Tamil Nadu', 'Chennai', 45, 'accepted'],
    ['Winter Camp', 'Seva Foundation', 'West Bengal', 'Kolkata', 60, 'pending']
];

const add = async () => {
    const [[{ n }]] = await db.query("SELECT COUNT(*) n FROM donor WHERE email LIKE '%@example.com'");
    if (n > 0) {
        console.log('Example data is already there. Run with --remove first to start again.');
        return;
    }

    const password = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
    const donorIds = [];
    for (const [i, [name, age, gender, group, city, pin]] of donors.entries()) {
        const email = `${name.split(' ')[0].toLowerCase()}@example.com`;
        const [r] = await db.query(
            `INSERT INTO donor (name, age, gender, bloodgroup, email, phone, address, pin, password)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [name, age, gender, group, email, `900000000${i}`, city, pin, password]
        );
        donorIds.push([r.insertId, group]);
    }

    const bankIds = [];
    for (const [i, [bankName, hospital, category, state, district, pin, action]] of banks.entries()) {
        const [r] = await db.query(
            `INSERT INTO bank (Blood_Bank_Name, Hospital_Name, Category, Person_Name, Email, Conatct_No,
                Licence_No, License_Issue, License_Expiry, No_Beds, state, district, Address, Pincode, Action)
             VALUES (?, ?, ?, ?, ?, ?, ?, CURDATE() - INTERVAL 1 YEAR, CURDATE() + INTERVAL 4 YEAR, ?, ?, ?, ?, ?, ?)`,
            [bankName, hospital, category, 'Example Contact', `bank${i + 1}@example.com`, `910000000${i}`,
                `EX-LIC-${1000 + i}`, 50 + i * 25, state, district, `${hospital}, ${district}`, pin, action]
        );
        if (action === 'accepted') bankIds.push(r.insertId);
    }

    for (const [i, [campName, org, state, district, inDays, action]] of camps.entries()) {
        await db.query(
            `INSERT INTO blood_camp (organization_name, camp_name, organizer_name, organizer_mobile_no,
                organizer_email_id, camp_date, camp_address, state, district, start_time, end_time, Action)
             VALUES (?, ?, ?, ?, ?, CURDATE() + INTERVAL ? DAY, ?, ?, ?, '09:00', '17:00', ?)`,
            [org, campName, 'Example Organizer', `920000000${i}`, `camp${i + 1}@example.com`,
                inDays, `Community Hall, ${district}`, state, district, action]
        );
    }

    // Four completed donations, spread over the accepted banks
    for (let i = 0; i < 4; i++) {
        const [donorId, group] = donorIds[i];
        await db.query(
            `INSERT INTO donation_history (bank_id, donor_id, blood_group, donation_date, expiry_date)
             VALUES (?, ?, ?, CURDATE() - INTERVAL ? DAY, CURDATE() - INTERVAL ? DAY + INTERVAL 42 DAY)`,
            [bankIds[i % bankIds.length], donorId, group, 10 + i * 7, 10 + i * 7]
        );
        await db.query('UPDATE donor SET total_donation = total_donation + 1 WHERE id = ?', [donorId]);
        // Each donation is one unit in the bank's stock
        await db.query(
            `INSERT INTO inventory (bank_id, bloodgroup, quantity, last_updated_date) VALUES (?, ?, 1, CURDATE())
             ON DUPLICATE KEY UPDATE quantity = quantity + 1, last_updated_date = CURDATE()`,
            [bankIds[i % bankIds.length], group]
        );
    }

    console.log(`Added ${donors.length} donors, ${banks.length} banks, ${camps.length} camps, 4 donations.`);
};

const remove = async () => {
    // Donations go with their donors and banks (ON DELETE CASCADE)
    const [d] = await db.query("DELETE FROM donor WHERE email LIKE '%@example.com'");
    const [b] = await db.query("DELETE FROM bank WHERE Email LIKE '%@example.com'");
    const [c] = await db.query("DELETE FROM blood_camp WHERE organizer_email_id LIKE '%@example.com'");
    console.log(`Removed ${d.affectedRows} donors, ${b.affectedRows} banks, ${c.affectedRows} camps.`);
};

(process.argv.includes('--remove') ? remove() : add())
    .then(() => process.exit(0))
    .catch((err) => { console.error(err.message); process.exit(1); });
