-- Add per-quotation delivery location fields.
-- Safe to run repeatedly on MySQL versions without ADD COLUMN IF NOT EXISTS.

SET @mbstore_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quotation_requests' AND COLUMN_NAME = 'customer_state') = 0,
  'ALTER TABLE quotation_requests ADD COLUMN customer_state VARCHAR(100) NULL AFTER customer_phone',
  'SELECT 1'
);
PREPARE mbstore_stmt FROM @mbstore_sql;
EXECUTE mbstore_stmt;
DEALLOCATE PREPARE mbstore_stmt;

SET @mbstore_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quotation_requests' AND COLUMN_NAME = 'customer_district') = 0,
  'ALTER TABLE quotation_requests ADD COLUMN customer_district VARCHAR(100) NULL AFTER customer_state',
  'SELECT 1'
);
PREPARE mbstore_stmt FROM @mbstore_sql;
EXECUTE mbstore_stmt;
DEALLOCATE PREPARE mbstore_stmt;

SET @mbstore_sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quotation_requests' AND COLUMN_NAME = 'customer_pincode') = 0,
  'ALTER TABLE quotation_requests ADD COLUMN customer_pincode VARCHAR(10) NULL AFTER customer_district',
  'SELECT 1'
);
PREPARE mbstore_stmt FROM @mbstore_sql;
EXECUTE mbstore_stmt;
DEALLOCATE PREPARE mbstore_stmt;
