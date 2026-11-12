CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NULL,
  role ENUM('Admin','Seller','Customer','Support','Manufacturer') NOT NULL,
  gender ENUM('Male','Female','Other') NULL,
  status ENUM('Pending','Verified','Rejected','Inactive') NOT NULL DEFAULT 'Pending',
  login_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role_status (role, status)
);
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_password_reset_expiry (user_id, expires_at)
);
CREATE TABLE IF NOT EXISTS seller_verifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  business_name VARCHAR(160) NOT NULL,
  gst_number CHAR(15) NOT NULL UNIQUE,
  contact_person VARCHAR(120) NOT NULL,
  verification_status ENUM('Pending','Verified','Rejected') NOT NULL DEFAULT 'Pending',
  verified_by BIGINT UNSIGNED NULL,
  verified_at TIMESTAMP NULL,
  remarks VARCHAR(500) NULL,
  CONSTRAINT fk_seller_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_seller_admin FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  jwt_token CHAR(64) NULL UNIQUE,
  refresh_token_hash CHAR(64) NULL UNIQUE,
  previous_refresh_token_hash CHAR(64) NULL,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  device VARCHAR(255) NULL,
  user_agent VARCHAR(255) NULL,
  ip_address VARCHAR(45) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_session_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_sessions_expiry (expires_at),
  INDEX idx_sessions_user_expiry (user_id, expires_at)
);

CREATE TABLE IF NOT EXISTS support_assignment_state (
  id TINYINT UNSIGNED PRIMARY KEY,
  last_support_id BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_assignment_last_support FOREIGN KEY (last_support_id) REFERENCES users(id) ON DELETE SET NULL
);
INSERT IGNORE INTO support_assignment_state (id, last_support_id) VALUES (1, NULL);

CREATE TABLE IF NOT EXISTS customer_profiles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  customer_id VARCHAR(32) NOT NULL UNIQUE,
  customer_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  phone_number VARCHAR(16) NULL UNIQUE,
  address VARCHAR(255) NULL,
  state VARCHAR(100) NULL,
  district VARCHAR(100) NULL,
  area VARCHAR(120) NULL,
  landmark VARCHAR(160) NULL,
  profile_completion TINYINT UNSIGNED NOT NULL DEFAULT 25,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_customer_profile_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_customer_profile_search (customer_name, state, district),
  INDEX idx_customer_profile_phone (phone_number)
);

CREATE TABLE IF NOT EXISTS seller_profiles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  seller_id VARCHAR(32) NOT NULL UNIQUE,
  seller_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  phone_number VARCHAR(16) NULL UNIQUE,
  address VARCHAR(255) NULL,
  state VARCHAR(100) NULL,
  district VARCHAR(100) NULL,
  area VARCHAR(120) NULL,
  landmark VARCHAR(160) NULL,
  company_name VARCHAR(160) NULL,
  business_email VARCHAR(254) NULL,
  gst CHAR(15) NULL UNIQUE,
  website VARCHAR(500) NULL,
  profile_completion TINYINT UNSIGNED NOT NULL DEFAULT 25,
  verification_status ENUM('Pending','Verified','Rejected') NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_seller_profile_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_seller_profile_search (seller_name, company_name),
  INDEX idx_seller_profile_location (state, district),
  INDEX idx_seller_profile_phone (phone_number)
);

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

CREATE TABLE IF NOT EXISTS companies (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  company_id VARCHAR(32) NOT NULL UNIQUE,
  company_name VARCHAR(160) NOT NULL UNIQUE,
  logo_name VARCHAR(255) NOT NULL,
  logo_mime VARCHAR(50) NOT NULL,
  logo_data MEDIUMBLOB NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  manufacturer_user_id BIGINT UNSIGNED NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_company_admin FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_company_manufacturer FOREIGN KEY (manufacturer_user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_company_name (company_name),
  INDEX idx_company_created (created_at)
);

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

CREATE TABLE IF NOT EXISTS categories (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL UNIQUE,
  slug VARCHAR(140) NOT NULL UNIQUE,
  image_url MEDIUMTEXT NULL,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_categories_slug (slug),
  INDEX idx_categories_status (status)
);

CREATE TABLE IF NOT EXISTS home_banners (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  subtitle VARCHAR(255) NULL,
  description VARCHAR(1000) NULL,
  image_url MEDIUMTEXT NOT NULL,
  button_text VARCHAR(80) NULL,
  button_link VARCHAR(500) NULL,
  display_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  start_date DATETIME NULL,
  end_date DATETIME NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_home_banner_admin FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
  INDEX idx_home_banners_visibility (status,start_date,end_date,display_order)
);

CREATE TABLE IF NOT EXISTS category_field_templates (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_id BIGINT UNSIGNED NOT NULL,
  field_key VARCHAR(80) NOT NULL,
  field_label VARCHAR(120) NOT NULL,
  field_type ENUM('text','number','select','textarea','boolean') NOT NULL DEFAULT 'text',
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_category_template_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
  UNIQUE KEY uq_category_field (category_id, field_key),
  INDEX idx_category_fields_order (category_id, sort_order)
);

CREATE TABLE IF NOT EXISTS products (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_code VARCHAR(32) NOT NULL UNIQUE,
  seller_id BIGINT UNSIGNED NOT NULL,
  category_id BIGINT UNSIGNED NOT NULL,
  company_id BIGINT UNSIGNED NULL,
  manufacturer_authorization_id BIGINT UNSIGNED NULL,
  product_name VARCHAR(180) NOT NULL,
  brand VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  availability ENUM('in_stock','low_stock','out_of_stock') NOT NULL DEFAULT 'in_stock',
  status ENUM('draft','active','inactive','pending','suspended','deleted') NOT NULL DEFAULT 'active',
  suspension_reason VARCHAR(500) NULL,
  suspended_at TIMESTAMP NULL,
  suspended_by BIGINT UNSIGNED NULL,
  views INT UNSIGNED NOT NULL DEFAULT 0,
  enquiries INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_product_seller FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_product_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
  CONSTRAINT fk_product_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
  CONSTRAINT fk_product_manufacturer_authorization FOREIGN KEY (manufacturer_authorization_id) REFERENCES seller_manufacturer_authorizations(id) ON DELETE SET NULL,
  CONSTRAINT fk_product_suspended_by FOREIGN KEY (suspended_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_products_seller (seller_id),
  INDEX idx_products_category (category_id),
  INDEX idx_products_company (company_id),
  INDEX idx_products_status (status),
  INDEX idx_products_status_created (status, created_at),
  INDEX idx_products_analytics (seller_id, category_id, company_id, created_at),
  INDEX idx_products_code (product_code),
  INDEX idx_products_search (product_name, brand)
);

CREATE TABLE IF NOT EXISTS product_attributes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  field_key VARCHAR(80) NOT NULL,
  field_label VARCHAR(120) NOT NULL,
  field_value TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_product_attribute_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  UNIQUE KEY uq_product_attribute (product_id, field_key),
  INDEX idx_product_attributes_product (product_id),
  INDEX idx_product_attributes_key (field_key)
);

CREATE TABLE IF NOT EXISTS product_images (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  image_url MEDIUMTEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_product_image_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  INDEX idx_product_images_product (product_id, sort_order)
);

CREATE TABLE IF NOT EXISTS product_documents (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  document_type VARCHAR(50) NOT NULL DEFAULT 'datasheet',
  file_url VARCHAR(1000) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_product_document_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  INDEX idx_product_documents_product (product_id)
);

CREATE TABLE IF NOT EXISTS product_reports (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(1000) NOT NULL,
  status ENUM('pending','reviewed','actioned','dismissed') NOT NULL DEFAULT 'pending',
  reviewed_by BIGINT UNSIGNED NULL,
  admin_note VARCHAR(500) NULL,
  reviewed_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_product_report_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_product_report_customer FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_product_report_admin FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_product_reports_status_created (status, created_at),
  INDEX idx_product_reports_product (product_id, status),
  INDEX idx_product_reports_customer (customer_id, created_at)
);

CREATE TABLE IF NOT EXISTS customer_product_views (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  view_count INT UNSIGNED NOT NULL DEFAULT 1,
  first_viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_customer_view_customer FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_customer_view_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  UNIQUE KEY uq_customer_product_view (customer_id, product_id),
  INDEX idx_customer_views_recent (customer_id, last_viewed_at),
  INDEX idx_customer_views_product (product_id)
);

CREATE TABLE IF NOT EXISTS quotation_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  quotation_number VARCHAR(32) NOT NULL UNIQUE,
  customer_id BIGINT UNSIGNED NOT NULL,
  seller_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  product_name_snapshot VARCHAR(180) NOT NULL,
  brand_snapshot VARCHAR(160) NOT NULL,
  seller_company_snapshot VARCHAR(160) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  customer_message VARCHAR(1000) NULL,
  customer_phone VARCHAR(16) NULL,
  customer_state VARCHAR(100) NULL,
  customer_district VARCHAR(100) NULL,
  customer_pincode VARCHAR(10) NULL,
  status ENUM('pending','quoted','rejected','accepted','declined') NOT NULL DEFAULT 'pending',
  seller_rejection_reason VARCHAR(1000) NULL,
  responded_at TIMESTAMP NULL,
  customer_decided_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_quotation_customer FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_quotation_seller FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_quotation_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  INDEX idx_quotation_customer (customer_id, created_at),
  INDEX idx_quotation_seller (seller_id, created_at),
  INDEX idx_quotation_product (product_id),
  INDEX idx_quotation_status (status),
  INDEX idx_quotation_status_created (status, created_at),
  INDEX idx_quotation_analytics (product_id, seller_id, customer_id, created_at)
);

CREATE TABLE IF NOT EXISTS quotation_responses (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  quotation_request_id BIGINT UNSIGNED NOT NULL UNIQUE,
  seller_id BIGINT UNSIGNED NOT NULL,
  price_per_unit DECIMAL(14,2) NOT NULL,
  total_price DECIMAL(14,2) NOT NULL,
  delivery_time VARCHAR(160) NOT NULL,
  message VARCHAR(1000) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_response_request FOREIGN KEY (quotation_request_id) REFERENCES quotation_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_response_seller FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE RESTRICT,
  INDEX idx_response_seller (seller_id)
);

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

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(180) NOT NULL,
  message VARCHAR(500) NOT NULL,
  entity_type VARCHAR(50) NULL,
  entity_id BIGINT UNSIGNED NULL,
  read_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notification_user_created (user_id, created_at),
  INDEX idx_notification_user_read (user_id, read_at)
);

CREATE TABLE IF NOT EXISTS seller_settings (
  seller_id BIGINT UNSIGNED PRIMARY KEY,
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  quotation_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  show_products BOOLEAN NOT NULL DEFAULT TRUE,
  show_availability BOOLEAN NOT NULL DEFAULT TRUE,
  email_updates BOOLEAN NOT NULL DEFAULT TRUE,
  weekly_summary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_seller_settings_user FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customer_settings (
  customer_id BIGINT UNSIGNED PRIMARY KEY,
  email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  enquiry_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_customer_settings_user FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS wishlists (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_wishlist_customer FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_wishlist_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  UNIQUE KEY uq_wishlist_customer_product (customer_id, product_id),
  INDEX idx_wishlist_customer (customer_id),
  INDEX idx_wishlist_product (product_id)
);

CREATE TABLE IF NOT EXISTS support_profiles (
  user_id BIGINT UNSIGNED PRIMARY KEY,
  support_id VARCHAR(32) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_support_profile_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_number VARCHAR(32) NOT NULL UNIQUE,
  created_by_type ENUM('Customer','Seller','Manufacturer','Support','Admin') NOT NULL,
  created_by_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NULL, seller_id BIGINT UNSIGNED NULL, manufacturer_id BIGINT UNSIGNED NULL, support_id BIGINT UNSIGNED NULL,
  subject VARCHAR(180) NOT NULL, description TEXT NOT NULL,
  category ENUM('Login / Account','Profile','Product','Catalogue','Quotation','Enquiry','Chat','Seller Issue','Customer Issue','Technical Issue','Notification','Other') NOT NULL,
  priority ENUM('Low','Medium','High','Critical') NOT NULL DEFAULT 'Medium',
  status ENUM('New','Assigned','In Progress','Waiting for Customer','Waiting for Seller','Resolved','Closed') NOT NULL DEFAULT 'New',
  related_product_id BIGINT UNSIGNED NULL, related_quotation_id BIGINT UNSIGNED NULL, related_enquiry_id BIGINT UNSIGNED NULL, related_chat_id BIGINT UNSIGNED NULL,
  assigned_at TIMESTAMP NULL, first_response_at TIMESTAMP NULL, resolved_at TIMESTAMP NULL, closed_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ticket_creator FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ticket_customer FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ticket_seller FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ticket_manufacturer FOREIGN KEY (manufacturer_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ticket_support FOREIGN KEY (support_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_ticket_product FOREIGN KEY (related_product_id) REFERENCES products(id) ON DELETE SET NULL,
  CONSTRAINT fk_ticket_quotation FOREIGN KEY (related_quotation_id) REFERENCES quotation_requests(id) ON DELETE SET NULL,
  INDEX idx_ticket_customer (customer_id,created_at), INDEX idx_ticket_seller (seller_id,created_at), INDEX idx_ticket_manufacturer (manufacturer_id,created_at), INDEX idx_ticket_support (support_id,status),
  INDEX idx_ticket_status_priority (status,priority), INDEX idx_ticket_created (created_at)
);

CREATE TABLE IF NOT EXISTS support_ticket_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, ticket_id BIGINT UNSIGNED NOT NULL,
  sender_type ENUM('Customer','Seller','Manufacturer','Support','Admin') NOT NULL, sender_id BIGINT UNSIGNED NOT NULL,
  audience ENUM('All','Customer','Seller','Manufacturer') NOT NULL DEFAULT 'All', message VARCHAR(2000) NOT NULL, attachment VARCHAR(1000) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ticket_message_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE,
  CONSTRAINT fk_ticket_message_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE RESTRICT, INDEX idx_ticket_messages (ticket_id,created_at)
);

CREATE TABLE IF NOT EXISTS support_ticket_internal_notes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, ticket_id BIGINT UNSIGNED NOT NULL, support_id BIGINT UNSIGNED NOT NULL,
  note VARCHAR(2000) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ticket_note_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE,
  CONSTRAINT fk_ticket_note_support FOREIGN KEY (support_id) REFERENCES users(id) ON DELETE RESTRICT, INDEX idx_ticket_notes (ticket_id,created_at)
);

CREATE TABLE IF NOT EXISTS support_follow_ups (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, ticket_id BIGINT UNSIGNED NOT NULL, support_id BIGINT UNSIGNED NOT NULL,
  follow_up_at DATETIME NOT NULL, reason VARCHAR(500) NOT NULL, status ENUM('Pending','Completed','Missed','Cancelled') NOT NULL DEFAULT 'Pending',
  notes VARCHAR(1000) NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_followup_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE,
  CONSTRAINT fk_followup_support FOREIGN KEY (support_id) REFERENCES users(id) ON DELETE RESTRICT,
  INDEX idx_followup_support_date (support_id,follow_up_at), INDEX idx_followup_status (status)
);
