-- Migration: Update notifications table to allow NULL user_id
-- user_id = NULL means notification for all customers
-- user_id = specific ID means notification for that customer only

-- Step 1: Make user_id column nullable (if it's not already)
ALTER TABLE notifications 
MODIFY COLUMN user_id INT NULL COMMENT 'NULL = for all customers, specific ID = for that customer only';

-- Step 2: Update existing records where user_id = 1 to NULL
-- (Assuming user_id = 1 was used as a placeholder for "all customers")
-- You may want to review these records first before running this
UPDATE notifications 
SET user_id = NULL 
WHERE user_id = 1;

-- Step 3: Add index on user_id if it doesn't exist (for better query performance)
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
