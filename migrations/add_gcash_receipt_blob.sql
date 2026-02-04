-- Add GCash receipt image BLOB column to orders table
-- This replaces the URL-based storage with actual image data
ALTER TABLE orders ADD COLUMN gcash_receipt_image LONGBLOB NULL AFTER gcash_receipt_url;
