-- Manufacturer lead distribution. The startup migration also creates these
-- tables safely with CREATE TABLE IF NOT EXISTS.
-- Back up the database before applying this migration manually.

CREATE TABLE IF NOT EXISTS manufacturer_leads (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  quotation_request_id BIGINT UNSIGNED NULL UNIQUE,
  manufacturer_user_id BIGINT UNSIGNED NOT NULL,
  assigned_seller_id BIGINT UNSIGNED NULL,
  assigned_authorization_id BIGINT UNSIGNED NULL,
  customer_name VARCHAR(120) NOT NULL,
  customer_email VARCHAR(254) NULL,
  customer_phone VARCHAR(16) NULL,
  product_interest VARCHAR(180) NOT NULL,
  district VARCHAR(100) NULL,
  state VARCHAR(100) NULL,
  customer_message VARCHAR(2000) NULL,
  status ENUM('Unassigned','Assigned','Contacted','Qualified','Won','Lost') NOT NULL DEFAULT 'Unassigned',
  assigned_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_manufacturer_lead_owner FOREIGN KEY (manufacturer_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_manufacturer_lead_quotation FOREIGN KEY (quotation_request_id) REFERENCES quotation_requests(id) ON DELETE SET NULL,
  CONSTRAINT fk_manufacturer_lead_seller FOREIGN KEY (assigned_seller_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_manufacturer_lead_authorization FOREIGN KEY (assigned_authorization_id) REFERENCES seller_manufacturer_authorizations(id) ON DELETE SET NULL,
  INDEX idx_manufacturer_lead_queue (manufacturer_user_id,status,created_at),
  INDEX idx_manufacturer_lead_seller (assigned_seller_id,status,updated_at)
);

SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='manufacturer_leads' AND COLUMN_NAME='quotation_request_id')=0,
  'ALTER TABLE manufacturer_leads ADD COLUMN quotation_request_id BIGINT UNSIGNED NULL UNIQUE AFTER id','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;
SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='manufacturer_leads' AND CONSTRAINT_NAME='fk_manufacturer_lead_quotation')=0,
  'ALTER TABLE manufacturer_leads ADD CONSTRAINT fk_manufacturer_lead_quotation FOREIGN KEY (quotation_request_id) REFERENCES quotation_requests(id) ON DELETE SET NULL','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;
SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='manufacturer_leads' AND COLUMN_NAME='customer_phone' AND IS_NULLABLE='NO')>0,
  'ALTER TABLE manufacturer_leads MODIFY COLUMN customer_phone VARCHAR(16) NULL','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;

CREATE TABLE IF NOT EXISTS manufacturer_lead_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  lead_id BIGINT UNSIGNED NOT NULL,
  actor_user_id BIGINT UNSIGNED NOT NULL,
  event_type ENUM('created','assigned','reassigned','status_changed') NOT NULL,
  from_seller_id BIGINT UNSIGNED NULL,
  to_seller_id BIGINT UNSIGNED NULL,
  from_status VARCHAR(24) NULL,
  to_status VARCHAR(24) NULL,
  details VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_manufacturer_lead_event_lead FOREIGN KEY (lead_id) REFERENCES manufacturer_leads(id) ON DELETE CASCADE,
  CONSTRAINT fk_manufacturer_lead_event_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_manufacturer_lead_event_from_seller FOREIGN KEY (from_seller_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_manufacturer_lead_event_to_seller FOREIGN KEY (to_seller_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_manufacturer_lead_events (lead_id,created_at)
);

-- Existing brand snapshots can be safely widened; no existing values are removed.
ALTER TABLE quotation_requests MODIFY COLUMN brand_snapshot VARCHAR(160) NOT NULL;
