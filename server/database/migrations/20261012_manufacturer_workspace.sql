-- Idempotent additions for manufacturer workspace, support tickets, and company links.

SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='companies' AND COLUMN_NAME='manufacturer_user_id')=0,
  'ALTER TABLE companies ADD COLUMN manufacturer_user_id BIGINT UNSIGNED NULL UNIQUE AFTER created_by','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;

SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='companies' AND COLUMN_NAME='manufacturer_user_id' AND NON_UNIQUE=0)=0,
  'ALTER TABLE companies ADD UNIQUE KEY uq_companies_manufacturer_user (manufacturer_user_id)','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;

SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='companies' AND COLUMN_NAME='manufacturer_user_id' AND REFERENCED_TABLE_NAME='users')=0,
  'ALTER TABLE companies ADD CONSTRAINT fk_company_manufacturer FOREIGN KEY (manufacturer_user_id) REFERENCES users(id) ON DELETE SET NULL','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;

ALTER TABLE support_tickets MODIFY COLUMN created_by_type ENUM('Customer','Seller','Manufacturer','Support','Admin') NOT NULL;
SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='support_tickets' AND COLUMN_NAME='manufacturer_id')=0,
  'ALTER TABLE support_tickets ADD COLUMN manufacturer_id BIGINT UNSIGNED NULL AFTER seller_id','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;

SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='support_tickets' AND CONSTRAINT_NAME='fk_ticket_manufacturer')=0,
  'ALTER TABLE support_tickets ADD CONSTRAINT fk_ticket_manufacturer FOREIGN KEY (manufacturer_id) REFERENCES users(id) ON DELETE RESTRICT','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;

SET @mbstore_sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='support_tickets' AND INDEX_NAME='idx_ticket_manufacturer')=0,
  'CREATE INDEX idx_ticket_manufacturer ON support_tickets(manufacturer_id,created_at)','SELECT 1');
PREPARE mbstore_stmt FROM @mbstore_sql; EXECUTE mbstore_stmt; DEALLOCATE PREPARE mbstore_stmt;

ALTER TABLE support_ticket_messages MODIFY COLUMN sender_type ENUM('Customer','Seller','Manufacturer','Support','Admin') NOT NULL;
ALTER TABLE support_ticket_messages MODIFY COLUMN audience ENUM('All','Customer','Seller','Manufacturer') NOT NULL DEFAULT 'All';
