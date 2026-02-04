-- Add GCash receipt URL column to orders table
ALTER TABLE orders ADD COLUMN gcash_receipt_url VARCHAR(500) NULL AFTER payment_status;

-- Add GCash reference number column if it doesn't exist
ALTER TABLE orders ADD COLUMN gcash_ref VARCHAR(100) NULL AFTER gcash_receipt_url;
