-- Create table for storing GCash QR code images as BLOB
-- This table stores the actual image data in the database

CREATE TABLE IF NOT EXISTS `gcash_qr_images` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `image_data` LONGBLOB NOT NULL COMMENT 'GCash QR code image stored as binary data',
  `file_name` VARCHAR(255) NULL COMMENT 'Original filename',
  `mime_type` VARCHAR(50) NULL COMMENT 'Image MIME type (e.g., image/png, image/jpeg)',
  `file_size` INT NULL COMMENT 'File size in bytes',
  `is_active` TINYINT(1) DEFAULT 1 COMMENT 'Whether this is the currently active QR code (only one should be active)',
  `uploaded_by` INT NULL COMMENT 'User ID who uploaded the image (admin/staff)',
  `description` TEXT NULL COMMENT 'Optional description or notes',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_is_active` (`is_active`),
  INDEX `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Stores GCash QR code images as BLOB for payment processing';

-- Note: When inserting a new active image, you should deactivate all others:
-- UPDATE gcash_qr_images SET is_active = 0 WHERE is_active = 1;
-- Then insert the new image with is_active = 1

