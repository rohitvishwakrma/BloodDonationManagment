const db = require('../config/db');

// Get donor by email
const getDonorByEmail = async (email) => {
    const [rows] = await db.query('SELECT * FROM donor WHERE email = ?', [email]);
    return rows[0];
};

// Get donor by ID
const getDonorById = async (id) => {
    const [rows] = await db.query('SELECT id, name, email, bloodgroup, gender, phone, address, pin, aadhar, total_donation, notify_urgent FROM donor WHERE id = ?', [id]);
    return rows[0];
};

// Pincode and whether to email about urgent requests nearby
const updateDonorAlerts = async (id, { pin, notifyUrgent }) => {
    await db.query('UPDATE donor SET pin = ?, notify_urgent = ? WHERE id = ?', [pin, notifyUrgent ? 1 : 0, id]);
};

// Get all donors
const getAllDonors = async () => {
    const [rows] = await db.query('SELECT id, name, email, bloodgroup, phone, address FROM donor');
    return rows;
};

// Create donor
const createDonor = async (data) => {
    const { name, age, gender, bloodgroup, email, phone, address, password, aadhar, father_name, pin } = data;

    const [result] = await db.query(
        `INSERT INTO donor (name, age, gender, bloodgroup, email, phone, address, password, aadhar, father_name, pin)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [name, age, gender, bloodgroup, email, phone, address, password, aadhar || null, father_name || null, pin || null]
    );
    return result.insertId;
};

// Update donor
const updateDonor = async (id, data) => {
    const { name, phone, address, password } = data;
    
    if (password) {
        const [result] = await db.query(
            'UPDATE donor SET name = ?, phone = ?, address = ?, password = ? WHERE id = ?',
            [name, phone, address, password, id]
        );
        return result.affectedRows;
    } else {
        const [result] = await db.query(
            'UPDATE donor SET name = ?, phone = ?, address = ? WHERE id = ?',
            [name, phone, address, id]
        );
        return result.affectedRows;
    }
};

// Get donation history
const getDonationHistory = async (donorId) => {
    const [rows] = await db.query(
        `SELECT d.*, b.Blood_Bank_Name 
         FROM donation d 
         JOIN bank b ON d.bank_id = b.bank_id 
         WHERE d.donor_id = ?
         ORDER BY d.application_date DESC`,
        [donorId]
    );
    return rows;
};

// Create donation request, with the donor's health answers
const createDonationRequest = async (donorId, bankId, selfCheck) => {
    const [result] = await db.query(
        'INSERT INTO donation (bank_id, donor_id, self_check) VALUES (?, ?, ?)',
        [bankId, donorId, JSON.stringify(selfCheck)]
    );
    return result.insertId;
};

// Search banks by location
const searchBanksByLocation = async (state, district) => {
    console.log('Searching for - State:', state, 'District:', district);
    
    const [rows] = await db.query(
        "SELECT *, Conatct_No AS Contact_No FROM bank WHERE state = ? AND district = ? AND Action = 'accepted'",
        [state, district]
    );
    
    console.log('Found banks:', rows.length);
    return rows;
};

module.exports = {
    getDonorByEmail,
    getDonorById,
    updateDonorAlerts,
    getAllDonors,
    createDonor,
    updateDonor,
    getDonationHistory,
    createDonationRequest,
    searchBanksByLocation
};