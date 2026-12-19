-- 002_item_discounts.sql (Organization Database Migration)
-- Adds per-product discount columns to document_items

ALTER TABLE document_items ADD COLUMN discount_pct REAL NOT NULL DEFAULT 0;
ALTER TABLE document_items ADD COLUMN discount_amount REAL NOT NULL DEFAULT 0;
