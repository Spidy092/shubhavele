-- Existing orders retain their original terms. Only local synthetic offers opt in.
ALTER TABLE payment_orders ADD COLUMN hosting_offer TEXT;
ALTER TABLE payment_orders ADD COLUMN hosting_days INTEGER CHECK (hosting_days BETWEEN 1 AND 36500);
