-- Blood Management schema (generated from PRD.md). Safe to re-run.
CREATE TABLE IF NOT EXISTS admin (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'admin',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS donor (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    age INT,
    gender VARCHAR(10),
    bloodgroup VARCHAR(5),
    email VARCHAR(100) UNIQUE NOT NULL,
    phone VARCHAR(15),
    address TEXT,
    pin VARCHAR(10),
    password VARCHAR(255) NOT NULL,
    aadhar VARCHAR(12) UNIQUE,
    father_name VARCHAR(100),
    total_donation INT DEFAULT 0,
    notify_urgent TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bank (
    bank_id INT AUTO_INCREMENT PRIMARY KEY,
    Blood_Bank_Name VARCHAR(200) NOT NULL,
    Hospital_Name VARCHAR(200),
    Category VARCHAR(100),
    Person_Name VARCHAR(100),
    Email VARCHAR(100),
    Conatct_No VARCHAR(15),
    Licence_No VARCHAR(100),
    License_Issue DATE,
    License_Expiry DATE,
    Website VARCHAR(200),
    No_Beds INT,
    state VARCHAR(50),
    district VARCHAR(50),
    Address TEXT,
    Pincode VARCHAR(10),
    Donor_Type VARCHAR(200),
    Donation_Type VARCHAR(200),
    Component_Type VARCHAR(200),
    Bag_Type VARCHAR(200),
    TTI_Type VARCHAR(200),
    Action VARCHAR(20) DEFAULT 'pending',
    low_stock_units INT NOT NULL DEFAULT 3,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bank_admin (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    bank_id INT,
    role VARCHAR(20) DEFAULT 'bank_admin',
    -- 1 after an admin resets the password: the bank must choose a new one before using the app
    must_change_password TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (bank_id) REFERENCES bank(bank_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS blood_camp (
    camp_id INT AUTO_INCREMENT PRIMARY KEY,
    organization_type VARCHAR(250) DEFAULT 'Charitable',
    organization_name VARCHAR(250),
    camp_name VARCHAR(250) NOT NULL,
    organizer_name VARCHAR(250) NOT NULL,
    organizer_mobile_no VARCHAR(15) NOT NULL,
    organizer_email_id VARCHAR(200) NOT NULL,
    camp_date DATE NOT NULL,
    camp_address VARCHAR(250),
    state VARCHAR(250) NOT NULL,
    district VARCHAR(250) NOT NULL,
    start_time TIME,
    end_time TIME,
    Action VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS donation (
    id INT AUTO_INCREMENT PRIMARY KEY,
    bank_id INT,
    donor_id INT,
    blood_type VARCHAR(5),
    donation_date DATE,
    donation_time TIME,
    status VARCHAR(20) DEFAULT 'pending',
    application_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    self_check JSON NULL,
    screening JSON NULL,
    deferral_reason VARCHAR(255) NULL,
    FOREIGN KEY (bank_id) REFERENCES bank(bank_id) ON DELETE CASCADE,
    FOREIGN KEY (donor_id) REFERENCES donor(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS donation_history (
    id INT AUTO_INCREMENT PRIMARY KEY,
    bank_id INT,
    donor_id INT,
    donation_id INT,
    blood_group VARCHAR(5),
    donation_date DATE,
    expiry_date DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'available',
    used_at DATETIME NULL,
    expiry_alerted TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (bank_id) REFERENCES bank(bank_id) ON DELETE CASCADE,
    FOREIGN KEY (donor_id) REFERENCES donor(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS inventory (
    id INT AUTO_INCREMENT PRIMARY KEY,
    bank_id INT,
    bloodgroup VARCHAR(5),
    quantity INT DEFAULT 0,
    last_updated_date DATE,
    low_alerted TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (bank_id) REFERENCES bank(bank_id) ON DELETE CASCADE,
    UNIQUE KEY unique_bank_blood (bank_id, bloodgroup)
);

-- One-time links to set a new password. Only a hash of the token is kept.
CREATE TABLE IF NOT EXISTS password_reset (
    id INT AUTO_INCREMENT PRIMARY KEY,
    account_type VARCHAR(10) NOT NULL,
    account_id INT NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY account (account_type, account_id)
);

-- Urgent requests for blood, posted by patients' families or hospitals.
-- pending -> open (admin approved, donors emailed) -> closed; or rejected.
CREATE TABLE IF NOT EXISTS blood_request (
    id INT AUTO_INCREMENT PRIMARY KEY,
    patient_name VARCHAR(100) NOT NULL,
    blood_group VARCHAR(5) NOT NULL,
    units INT NOT NULL,
    hospital VARCHAR(200) NOT NULL,
    state VARCHAR(50) NOT NULL,
    district VARCHAR(50) NOT NULL,
    pin VARCHAR(10) NOT NULL,
    contact_name VARCHAR(100) NOT NULL,
    contact_phone VARCHAR(15) NOT NULL,
    contact_email VARCHAR(100) NOT NULL,
    needed_by DATE NOT NULL,
    note VARCHAR(500) NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    donors_notified INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    KEY status_needed (status, needed_by)
);

-- Default admin (username: admin). Password hash from PRD.md.
INSERT IGNORE INTO admin (username, email, password)
VALUES ('admin', 'admin@bloodbank.com', '$2b$10$3STp60yATywyGznR3vOlUOeBWhbKSiU4SArBGnGAIi2gtY89tLWgW');
