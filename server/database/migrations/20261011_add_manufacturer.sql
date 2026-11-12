-- Back up the database before applying this migration.
-- Repeatable, non-destructive addition of Manufacturer accounts and profiles.
ALTER TABLE users
  MODIFY COLUMN role ENUM('Admin','Seller','Customer','Support','Manufacturer') NOT NULL;

CREATE TABLE IF NOT EXISTS manufacturer_profiles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  manufacturer_id VARCHAR(32) NOT NULL UNIQUE,
  company_name VARCHAR(160) NOT NULL,
  company_email VARCHAR(254) NOT NULL,
  contact_number VARCHAR(16) NOT NULL,
  website_url VARCHAR(500) NULL,
  establishment_year SMALLINT UNSIGNED NULL,
  manufacturer_category VARCHAR(120) NOT NULL,
  product_categories JSON NOT NULL,
  company_description TEXT NULL,
  address VARCHAR(255) NULL,
  state VARCHAR(100) NULL,
  district VARCHAR(100) NULL,
  pincode VARCHAR(10) NULL,
  profile_completion TINYINT UNSIGNED NOT NULL DEFAULT 50,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_manufacturer_profile_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_manufacturer_profile_company (company_name),
  INDEX idx_manufacturer_profile_location (state, district)
);
