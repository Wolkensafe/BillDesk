-- 003_product_discounts.sql (Organization Database Migration)
-- Adds default product-wise discount percentage to products

ALTER TABLE products ADD COLUMN discount_pct REAL NOT NULL DEFAULT 0;
