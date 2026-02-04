-- SQL commands to set up the points conversion rate system
-- Run these commands in your MySQL database

-- 1. Ensure system_settings table exists (if not already created)
CREATE TABLE IF NOT EXISTS system_settings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    setting_key VARCHAR(100) UNIQUE NOT NULL,
    setting_value TEXT,
    description TEXT,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. Insert or update the points_per_peso setting (100 points = 1 peso)
INSERT INTO system_settings (setting_key, setting_value, description)
VALUES ('points_per_peso', '100', 'Number of Acclivity points equivalent to 1 peso')
ON DUPLICATE KEY UPDATE
    setting_value = '100',
    description = 'Number of Acclivity points equivalent to 1 peso',
    updated_at = CURRENT_TIMESTAMP;

-- 3. Verify the setting was created/updated
SELECT * FROM system_settings WHERE setting_key = 'points_per_peso';

-- Note: The conversion_rate column should already be added to user_earnings table
-- If not, run the ALTER TABLE command from add_conversion_rate_column.sql

