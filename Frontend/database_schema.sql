
-- SecureShield Security Management System Database Schema
-- MySQL Database Structure

-- Create Database
CREATE DATABASE IF NOT EXISTS secureshield_db;
USE secureshield_db;

-- 1. Users Table (for Login/Signup)
CREATE TABLE users (
    id INT PRIMARY KEY AUTO_INCREMENT,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('admin', 'manager', 'supervisor') DEFAULT 'manager',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    last_login TIMESTAMP NULL,
    
    INDEX idx_email (email),
    INDEX idx_role (role)
);

-- 2. Site Owners Table (Updated with new fields)
CREATE TABLE site_owners (
    id INT PRIMARY KEY AUTO_INCREMENT,
    customer_name VARCHAR(255) NOT NULL,
    contact_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(20) NOT NULL,
    address TEXT NOT NULL,
    postcode VARCHAR(20) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_by INT,
    
    INDEX idx_email (email),
    INDEX idx_customer_name (customer_name),
    INDEX idx_contact_name (contact_name),
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 3. Sites Table
CREATE TABLE sites (
    id INT PRIMARY KEY AUTO_INCREMENT,
    site_name VARCHAR(255) NOT NULL,
    site_address TEXT NOT NULL,
    site_owner_id INT NOT NULL,
    contact_person VARCHAR(255),
    contact_phone VARCHAR(20),
    site_type ENUM('residential', 'commercial', 'industrial', 'retail', 'warehouse') NOT NULL,
    security_level ENUM('basic', 'standard', 'high', 'maximum') DEFAULT 'standard',
    access_instructions TEXT,
    emergency_contacts JSON,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_by INT,
    
    INDEX idx_site_name (site_name),
    INDEX idx_site_owner (site_owner_id),
    INDEX idx_site_type (site_type),
    FOREIGN KEY (site_owner_id) REFERENCES site_owners(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 4. Officers Table (Updated with new fields)
CREATE TABLE officers (
    id INT PRIMARY KEY AUTO_INCREMENT,
    staff_name VARCHAR(255) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    address TEXT NOT NULL,
    sia_licence_number VARCHAR(50) UNIQUE NOT NULL,
    licence_expiry_date DATE NOT NULL,
    visa_type VARCHAR(100) NOT NULL,
    visa_expiry DATE,
    employee_id VARCHAR(50) UNIQUE,
    emergency_contact_name VARCHAR(255),
    emergency_contact_phone VARCHAR(20),
    certifications JSON,
    hourly_rate DECIMAL(10,2),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_by INT,
    
    INDEX idx_email (email),
    INDEX idx_sia_licence (sia_licence_number),
    INDEX idx_licence_expiry (licence_expiry_date),
    INDEX idx_staff_name (staff_name),
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 5. Services Table (Updated with service types)
CREATE TABLE services (
    id INT PRIMARY KEY AUTO_INCREMENT,
    service_name VARCHAR(255) NOT NULL,
    service_description TEXT,
    service_type ENUM('patrol', 'static_guard', 'alarm_response', 'access_control', 'surveillance') NOT NULL,
    billing_type ENUM('per_hour', 'per_visit') NOT NULL DEFAULT 'per_hour',
    rate DECIMAL(10,2) NOT NULL,
    minimum_duration INT DEFAULT 1, -- minimum hours for per_hour, minimum visits for per_visit
    requires_certification BOOLEAN DEFAULT FALSE,
    equipment_required JSON,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_by INT,
    
    INDEX idx_service_name (service_name),
    INDEX idx_service_type (service_type),
    INDEX idx_billing_type (billing_type),
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 6. Shifts Table
CREATE TABLE shifts (
    id INT PRIMARY KEY AUTO_INCREMENT,
    site_id INT NOT NULL,
    service_id INT NOT NULL,
    shift_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    status ENUM('scheduled', 'in_progress', 'completed', 'cancelled') DEFAULT 'scheduled',
    notes TEXT,
    special_instructions TEXT,
    total_cost DECIMAL(10,2),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_by INT,
    
    INDEX idx_site_date (site_id, shift_date),
    INDEX idx_shift_date (shift_date),
    INDEX idx_status (status),
    FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 7. Shift Assignments Table (for multiple officers per shift)
CREATE TABLE shift_assignments (
    id INT PRIMARY KEY AUTO_INCREMENT,
    shift_id INT NOT NULL,
    officer_id INT NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    hourly_rate DECIMAL(10,2),
    status ENUM('assigned', 'checked_in', 'checked_out', 'absent') DEFAULT 'assigned',
    check_in_time TIMESTAMP NULL,
    check_out_time TIMESTAMP NULL,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    INDEX idx_shift_officer (shift_id, officer_id),
    INDEX idx_officer_date (officer_id, shift_id),
    FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE CASCADE,
    FOREIGN KEY (officer_id) REFERENCES officers(id) ON DELETE CASCADE,
    
    UNIQUE KEY unique_shift_officer (shift_id, officer_id)
);

-- 8. Shift Reports Table
CREATE TABLE shift_reports (
    id INT PRIMARY KEY AUTO_INCREMENT,
    shift_assignment_id INT NOT NULL,
    report_type ENUM('incident', 'patrol', 'maintenance', 'general') DEFAULT 'general',
    report_title VARCHAR(255),
    report_content TEXT NOT NULL,
    incident_time TIMESTAMP NULL,
    location_details TEXT,
    action_taken TEXT,
    follow_up_required BOOLEAN DEFAULT FALSE,
    photos JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    INDEX idx_shift_assignment (shift_assignment_id),
    INDEX idx_report_type (report_type),
    INDEX idx_incident_time (incident_time),
    FOREIGN KEY (shift_assignment_id) REFERENCES shift_assignments(id) ON DELETE CASCADE
);

-- Insert Sample Data

-- Sample Admin User (Password: admin123 - should be properly hashed in production)
INSERT INTO users (full_name, email, password_hash, role) VALUES 
('Admin User', 'admin@secureshield.com', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewRuB4iK.8jdHMTK', 'admin'),
('Manager User', 'manager@secureshield.com', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewRuB4iK.8jdHMTK', 'manager');

-- Sample Site Owners (Updated with new fields)
INSERT INTO site_owners (customer_name, contact_name, email, phone, address, postcode, created_by) VALUES 
('Smith Corporation', 'John Smith', 'john@smithcorp.com', '555-0123', '123 Business Ave, City, State', '12345', 1),
('Tech Solutions Inc', 'Sarah Johnson', 'sarah@techsolutions.com', '555-0456', '456 Tech Street, City, State', '67890', 1),
('Green Valley Mall', 'Mike Wilson', 'mike@greenvalley.com', '555-0789', '789 Shopping Center Blvd, City, State', '54321', 1);

-- Sample Sites
INSERT INTO sites (site_name, site_address, site_owner_id, contact_person, contact_phone, site_type, security_level, created_by) VALUES 
('Smith Corp Headquarters', '123 Business Ave, City, State 12345', 1, 'John Smith', '555-0123', 'commercial', 'high', 1),
('Tech Solutions Warehouse', '789 Storage Lane, City, State 54321', 2, 'Sarah Johnson', '555-0456', 'warehouse', 'standard', 1),
('Green Valley Shopping Center', '789 Shopping Center Blvd, City, State 54321', 3, 'Mike Wilson', '555-0789', 'retail', 'standard', 1);

-- Sample Officers (Updated with new fields)
INSERT INTO officers (staff_name, phone, email, address, sia_licence_number, licence_expiry_date, visa_type, visa_expiry, employee_id, created_by) VALUES 
('Michael Johnson', '555-0111', 'michael.johnson@security.com', '123 Main Street, City, State 12345', 'SIA-001-2024', '2025-01-15', 'UK Citizen', NULL, 'EMP001', 1),
('Sarah Davis', '555-0222', 'sarah.davis@security.com', '456 Oak Avenue, City, State 67890', 'SIA-002-2024', '2025-02-01', 'Work Visa', '2025-12-31', 'EMP002', 1),
('Robert Wilson', '555-0333', 'robert.wilson@security.com', '789 Pine Road, City, State 54321', 'SIA-003-2024', '2025-01-20', 'Permanent Resident', NULL, 'EMP003', 1),
('Emma Thompson', '555-0444', 'emma.thompson@security.com', '321 Elm Street, City, State 98765', 'SIA-004-2024', '2025-03-10', 'EU Citizen', NULL, 'EMP004', 1);

-- Sample Services (Updated with billing types)
INSERT INTO services (service_name, service_description, service_type, billing_type, rate, minimum_duration, created_by) VALUES 
('Static Security Guard', 'Stationary security officer for premises protection', 'static_guard', 'per_hour', 25.00, 4, 1),
('Mobile Patrol Service', 'Mobile security patrol with vehicle', 'patrol', 'per_visit', 45.00, 1, 1),
('Access Control', 'Monitoring and controlling site access', 'access_control', 'per_hour', 28.00, 8, 1),
('Alarm Response', 'Emergency alarm response service', 'alarm_response', 'per_visit', 75.00, 1, 1),
('CCTV Surveillance', 'Professional CCTV monitoring service', 'surveillance', 'per_hour', 22.00, 12, 1);

-- Sample Shifts
INSERT INTO shifts (site_id, service_id, shift_date, start_time, end_time, total_cost, created_by) VALUES 
(1, 1, CURDATE(), '08:00:00', '16:00:00', 200.00, 1),
(2, 2, CURDATE(), '18:00:00', '06:00:00', 45.00, 1),
(3, 3, DATE_ADD(CURDATE(), INTERVAL 1 DAY), '09:00:00', '17:00:00', 224.00, 1),
(1, 4, DATE_ADD(CURDATE(), INTERVAL 2 DAY), '20:00:00', '20:30:00', 75.00, 1);

-- Sample Shift Assignments
INSERT INTO shift_assignments (shift_id, officer_id, start_time, end_time, hourly_rate) VALUES 
(1, 1, '08:00:00', '16:00:00', 25.00),
(2, 2, '18:00:00', '06:00:00', 30.00),
(3, 3, '09:00:00', '17:00:00', 28.00),
(4, 4, '20:00:00', '20:30:00', 30.00);

-- Useful Queries for Application

-- Login Query
-- SELECT id, full_name, email, role, is_active FROM users WHERE email = ? AND password_hash = ?;

-- Signup Query
-- INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, 'manager');

-- Get Site Owners with Pagination
-- SELECT * FROM site_owners WHERE is_active = TRUE ORDER BY created_at DESC LIMIT ? OFFSET ?;

-- Search Site Owners
-- SELECT * FROM site_owners 
-- WHERE is_active = TRUE 
-- AND (customer_name LIKE ? OR contact_name LIKE ? OR email LIKE ?) 
-- ORDER BY customer_name;

-- Get Sites with Owner Information
-- SELECT s.*, so.customer_name, so.contact_name as owner_contact_name 
-- FROM sites s 
-- JOIN site_owners so ON s.site_owner_id = so.id 
-- WHERE s.is_active = TRUE;

-- Get Officers with Licence Expiry Check
-- SELECT o.*, 
--        DATEDIFF(licence_expiry_date, CURDATE()) as days_until_expiry,
--        CASE WHEN visa_expiry IS NOT NULL THEN DATEDIFF(visa_expiry, CURDATE()) ELSE NULL END as days_until_visa_expiry
-- FROM officers o 
-- WHERE o.is_active = TRUE 
-- ORDER BY licence_expiry_date;

-- Get Services by Type
-- SELECT * FROM services 
-- WHERE is_active = TRUE 
-- AND (service_type = ? OR billing_type = ?) 
-- ORDER BY service_name;

-- Get Shifts with Complete Information
-- SELECT sh.*, st.site_name, sv.service_name, sv.billing_type, sv.rate, so.customer_name, so.contact_name
-- FROM shifts sh
-- JOIN sites st ON sh.site_id = st.id
-- JOIN services sv ON sh.service_id = sv.id
-- JOIN site_owners so ON st.site_owner_id = so.id
-- WHERE sh.shift_date BETWEEN ? AND ?
-- ORDER BY sh.shift_date, sh.start_time;

-- Get Shift Assignments with Officer Details
-- SELECT sa.*, o.staff_name, o.phone, o.sia_licence_number, sh.shift_date, st.site_name, sv.service_name
-- FROM shift_assignments sa
-- JOIN officers o ON sa.officer_id = o.id
-- JOIN shifts sh ON sa.shift_id = sh.id
-- JOIN sites st ON sh.site_id = st.id
-- JOIN services sv ON sh.service_id = sv.id
-- WHERE sh.shift_date = ?
-- ORDER BY sh.start_time;

-- Officer Availability Check
-- SELECT o.staff_name, o.id
-- FROM officers o
-- WHERE o.is_active = TRUE
-- AND o.id NOT IN (
--     SELECT DISTINCT sa.officer_id
--     FROM shift_assignments sa
--     JOIN shifts sh ON sa.shift_id = sh.id
--     WHERE sh.shift_date = ?
--     AND ((? BETWEEN sa.start_time AND sa.end_time) OR (? BETWEEN sa.start_time AND sa.end_time))
-- );

-- Calculate Shift Costs
-- UPDATE shifts sh
-- JOIN services sv ON sh.service_id = sv.id
-- SET sh.total_cost = CASE 
--     WHEN sv.billing_type = 'per_hour' THEN 
--         sv.rate * TIMESTAMPDIFF(HOUR, 
--             TIMESTAMP(sh.shift_date, sh.start_time), 
--             TIMESTAMP(sh.shift_date, sh.end_time)
--         )
--     WHEN sv.billing_type = 'per_visit' THEN sv.rate
--     ELSE 0
-- END
-- WHERE sh.id = ?;

-- Monthly Revenue Report
-- SELECT 
--     YEAR(sh.shift_date) as year,
--     MONTH(sh.shift_date) as month,
--     COUNT(*) as total_shifts,
--     SUM(sh.total_cost) as total_revenue,
--     sv.billing_type,
--     sv.service_name
-- FROM shifts sh
-- JOIN services sv ON sh.service_id = sv.id
-- WHERE sh.status = 'completed'
-- AND sh.shift_date >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
-- GROUP BY YEAR(sh.shift_date), MONTH(sh.shift_date), sv.billing_type, sv.service_name
-- ORDER BY year DESC, month DESC;
