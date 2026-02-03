-- Add order_type column to orders table
-- This column stores whether the order is 'pickup' or 'delivery'

ALTER TABLE orders 
ADD COLUMN order_type ENUM('pickup', 'delivery') NOT NULL DEFAULT 'delivery' 
AFTER delivery_address_id;

-- Update existing orders to 'delivery' if they have a delivery_address_id, otherwise 'pickup'
-- Note: This assumes existing orders without delivery_address_id are pickup orders
UPDATE orders 
SET order_type = CASE 
    WHEN delivery_address_id IS NOT NULL THEN 'delivery'
    ELSE 'pickup'
END
WHERE order_type = 'delivery'; -- Only update if default was applied

-- Add index for better query performance when filtering by order type
CREATE INDEX idx_order_type ON orders(order_type);

