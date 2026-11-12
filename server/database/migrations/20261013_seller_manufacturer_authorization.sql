-- Idempotent seller/manufacturer authorization schema additions.
CREATE TABLE IF NOT EXISTS seller_manufacturer_authorizations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_id BIGINT UNSIGNED NOT NULL,
  authorization_key VARCHAR(180) NOT NULL,
  request_type ENUM('Manufacturer','External') NOT NULL,
  manufacturer_user_id BIGINT UNSIGNED NULL,
  external_manufacturer_name VARCHAR(160) NULL,
  license_number VARCHAR(120) NULL,
  license_file_name VARCHAR(255) NULL,
  license_file_mime VARCHAR(80) NULL,
  license_file_data MEDIUMBLOB NULL,
  status ENUM('Pending','Approved','Rejected') NOT NULL DEFAULT 'Pending',
  decision_note VARCHAR(500) NULL,
  decided_by BIGINT UNSIGNED NULL,
  decided_at TIMESTAMP NULL,
  approved_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_seller_authorization_seller FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_seller_authorization_manufacturer FOREIGN KEY (manufacturer_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_seller_authorization_reviewer FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE KEY uq_seller_authorization_brand (seller_id, authorization_key),
  INDEX idx_manufacturer_authorization_queue (manufacturer_user_id, status, created_at),
  INDEX idx_seller_authorization_status (seller_id, status, created_at)
);

SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='seller_manufacturer_authorizations' AND COLUMN_NAME='approved_at')=0,
  'ALTER TABLE seller_manufacturer_authorizations ADD COLUMN approved_at TIMESTAMP NULL AFTER decided_at','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;

SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='manufacturer_authorization_id')=0,
  'ALTER TABLE products ADD COLUMN manufacturer_authorization_id BIGINT UNSIGNED NULL AFTER company_id','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;

SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND CONSTRAINT_NAME='fk_product_manufacturer_authorization')=0,
  'ALTER TABLE products ADD CONSTRAINT fk_product_manufacturer_authorization FOREIGN KEY (manufacturer_authorization_id) REFERENCES seller_manufacturer_authorizations(id) ON DELETE SET NULL','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;

ALTER TABLE products MODIFY COLUMN brand VARCHAR(160) NOT NULL;
