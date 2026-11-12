const fs = require("fs/promises");
const path = require("path");
const { pool } = require("./database");

const schemaPath = path.resolve(__dirname, "../../database/schema.sql");

async function migrate() {
  const schema = await fs.readFile(schemaPath, "utf8");
  const statements = schema
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) => statement.trim())
    .filter(Boolean);

  const connection = await pool.getConnection();
  try {
    for (const statement of statements) {
      await connection.query(statement);
    }
    const [companyColumns] = await connection.query("SHOW COLUMNS FROM companies");
    if (!companyColumns.some((column) => column.Field === "manufacturer_user_id")) await connection.query("ALTER TABLE companies ADD COLUMN manufacturer_user_id BIGINT UNSIGNED NULL UNIQUE AFTER created_by");
    const [companyIndexes] = await connection.query("SHOW INDEX FROM companies");
    if (!companyIndexes.some((index) => index.Column_name === "manufacturer_user_id" && Number(index.Non_unique) === 0)) {
      const [duplicateManufacturerLinks] = await connection.query("SELECT manufacturer_user_id FROM companies WHERE manufacturer_user_id IS NOT NULL GROUP BY manufacturer_user_id HAVING COUNT(*)>1 LIMIT 1");
      if (duplicateManufacturerLinks.length) throw new Error("Cannot add the unique manufacturer-company link: duplicate manufacturer links already exist in companies.");
      await connection.query("ALTER TABLE companies ADD UNIQUE KEY uq_companies_manufacturer_user (manufacturer_user_id)");
    }
    const [companyConstraints] = await connection.query("SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='companies' AND COLUMN_NAME='manufacturer_user_id' AND REFERENCED_TABLE_NAME='users'");
    if (!companyConstraints.length) await connection.query("ALTER TABLE companies ADD CONSTRAINT fk_company_manufacturer FOREIGN KEY (manufacturer_user_id) REFERENCES users(id) ON DELETE SET NULL");
    const [ticketColumns] = await connection.query("SHOW COLUMNS FROM support_tickets");
    if (!ticketColumns.some((column) => column.Field === "manufacturer_id")) await connection.query("ALTER TABLE support_tickets ADD COLUMN manufacturer_id BIGINT UNSIGNED NULL AFTER seller_id");
    const creatorType = ticketColumns.find((column) => column.Field === "created_by_type");
    if (creatorType && !creatorType.Type.includes("Manufacturer")) await connection.query("ALTER TABLE support_tickets MODIFY COLUMN created_by_type ENUM('Customer','Seller','Manufacturer','Support','Admin') NOT NULL");
    const [ticketConstraints] = await connection.query("SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='support_tickets' AND COLUMN_NAME='manufacturer_id' AND REFERENCED_TABLE_NAME='users'");
    if (!ticketConstraints.length) await connection.query("ALTER TABLE support_tickets ADD CONSTRAINT fk_ticket_manufacturer FOREIGN KEY (manufacturer_id) REFERENCES users(id) ON DELETE RESTRICT");
    const [ticketIndexes] = await connection.query("SHOW INDEX FROM support_tickets");
    if (!ticketIndexes.some((index) => index.Key_name === "idx_ticket_manufacturer")) await connection.query("CREATE INDEX idx_ticket_manufacturer ON support_tickets(manufacturer_id,created_at)");
    const [messageColumns] = await connection.query("SHOW COLUMNS FROM support_ticket_messages");
    const senderType = messageColumns.find((column) => column.Field === "sender_type");
    if (senderType && !senderType.Type.includes("Manufacturer")) await connection.query("ALTER TABLE support_ticket_messages MODIFY COLUMN sender_type ENUM('Customer','Seller','Manufacturer','Support','Admin') NOT NULL");
    const audience = messageColumns.find((column) => column.Field === "audience");
    if (audience && !audience.Type.includes("Manufacturer")) await connection.query("ALTER TABLE support_ticket_messages MODIFY COLUMN audience ENUM('All','Customer','Seller','Manufacturer') NOT NULL DEFAULT 'All'");
    const [authorizationProductColumns] = await connection.query("SHOW COLUMNS FROM products");
    if (!authorizationProductColumns.some((column) => column.Field === "manufacturer_authorization_id")) await connection.query("ALTER TABLE products ADD COLUMN manufacturer_authorization_id BIGINT UNSIGNED NULL AFTER company_id");
    const [authorizationConstraints] = await connection.query("SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND COLUMN_NAME='manufacturer_authorization_id' AND REFERENCED_TABLE_NAME='seller_manufacturer_authorizations'");
    if (!authorizationConstraints.length) await connection.query("ALTER TABLE products ADD CONSTRAINT fk_product_manufacturer_authorization FOREIGN KEY (manufacturer_authorization_id) REFERENCES seller_manufacturer_authorizations(id) ON DELETE SET NULL");
    const [authorizationColumns] = await connection.query("SHOW COLUMNS FROM seller_manufacturer_authorizations");
    if (!authorizationColumns.some((column) => column.Field === "approved_at")) await connection.query("ALTER TABLE seller_manufacturer_authorizations ADD COLUMN approved_at TIMESTAMP NULL AFTER decided_at");
    await connection.query(`CREATE TABLE IF NOT EXISTS manufacturer_leads (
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
    )`);
    const [manufacturerLeadColumns] = await connection.query("SHOW COLUMNS FROM manufacturer_leads");
    if (!manufacturerLeadColumns.some((column) => column.Field === "quotation_request_id")) await connection.query("ALTER TABLE manufacturer_leads ADD COLUMN quotation_request_id BIGINT UNSIGNED NULL UNIQUE AFTER id");
    const manufacturerPhone = manufacturerLeadColumns.find((column) => column.Field === "customer_phone");
    if (manufacturerPhone && manufacturerPhone.Null === "NO") await connection.query("ALTER TABLE manufacturer_leads MODIFY COLUMN customer_phone VARCHAR(16) NULL");
    const [manufacturerLeadConstraints] = await connection.query("SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='manufacturer_leads' AND COLUMN_NAME='quotation_request_id' AND REFERENCED_TABLE_NAME='quotation_requests'");
    if (!manufacturerLeadConstraints.length) await connection.query("ALTER TABLE manufacturer_leads ADD CONSTRAINT fk_manufacturer_lead_quotation FOREIGN KEY (quotation_request_id) REFERENCES quotation_requests(id) ON DELETE SET NULL");
    await connection.query(`CREATE TABLE IF NOT EXISTS manufacturer_lead_events (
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
    )`);
    // Non-destructive upgrade path for older account schemas.
    const [userColumns] = await connection.query("SHOW COLUMNS FROM users");
    const userColumnNames = new Set(userColumns.map((column) => column.Field));
    if (!userColumnNames.has("email")) await connection.query("ALTER TABLE users ADD COLUMN email VARCHAR(254) NULL UNIQUE AFTER name");
    if (!userColumnNames.has("email_verified")) await connection.query("ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE AFTER login_allowed");
    if (!userColumnNames.has("password_hash")) await connection.query("ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NULL AFTER email");
    if (userColumnNames.has("phone")) await connection.query("ALTER TABLE users MODIFY COLUMN phone VARCHAR(16) NULL");
    const roleColumn = userColumns.find((column) => column.Field === "role");
    if (roleColumn && (!roleColumn.Type.includes("Support") || !roleColumn.Type.includes("Manufacturer"))) await connection.query("ALTER TABLE users MODIFY COLUMN role ENUM('Admin','Seller','Customer','Support','Manufacturer') NOT NULL");
    if (!userColumnNames.has("gender")) await connection.query("ALTER TABLE users ADD COLUMN gender ENUM('Male','Female','Other') NULL AFTER role");
    const [accountsWithoutEmail] = await connection.query("SELECT COUNT(*) AS total FROM users WHERE email IS NULL OR TRIM(email)=''");
    if (Number(accountsWithoutEmail[0]?.total || 0) > 0) {
      throw new Error("Database upgrade stopped safely: existing user accounts are missing email addresses. Add valid unique emails before starting MB Store.");
    }
    const [sessionIndexes] = await connection.query("SHOW INDEX FROM sessions");
    if (!sessionIndexes.some((index) => index.Key_name === "idx_sessions_user_expiry")) {
      await connection.query("CREATE INDEX idx_sessions_user_expiry ON sessions(user_id,expires_at)");
    }
    const [sessionColumns] = await connection.query("SHOW COLUMNS FROM sessions");
    const sessionColumnNames = new Set(sessionColumns.map((column) => column.Field));
    if (!sessionColumnNames.has("refresh_token_hash")) await connection.query("ALTER TABLE sessions ADD COLUMN refresh_token_hash CHAR(64) NULL UNIQUE AFTER jwt_token");
    if (!sessionColumnNames.has("previous_refresh_token_hash")) await connection.query("ALTER TABLE sessions ADD COLUMN previous_refresh_token_hash CHAR(64) NULL AFTER refresh_token_hash");
    if (!sessionColumnNames.has("revoked_at")) await connection.query("ALTER TABLE sessions ADD COLUMN revoked_at DATETIME NULL AFTER expires_at");
    if (!sessionColumnNames.has("user_agent")) await connection.query("ALTER TABLE sessions ADD COLUMN user_agent VARCHAR(255) NULL AFTER device");
    if (!sessionColumnNames.has("updated_at")) await connection.query("ALTER TABLE sessions ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at");
    const jwtColumn = sessionColumns.find((column) => column.Field === "jwt_token");
    if (jwtColumn && jwtColumn.Null === "NO") await connection.query("ALTER TABLE sessions MODIFY COLUMN jwt_token CHAR(64) NULL");
    // Keep session history intact during schema migration; expired and revoked
    // rows are ignored by authentication and may be cleaned up separately.

    const [sellerColumns] = await connection.query("SHOW COLUMNS FROM seller_verifications");
    const sellerColumnNames = new Set(sellerColumns.map((column) => column.Field));
    if (!sellerColumnNames.has("business_name")) await connection.query("ALTER TABLE seller_verifications ADD COLUMN business_name VARCHAR(160) NULL AFTER user_id");
    if (!sellerColumnNames.has("contact_person")) await connection.query("ALTER TABLE seller_verifications ADD COLUMN contact_person VARCHAR(120) NULL AFTER gst_number");
    // The fresh schema requires these fields; older accounts can safely inherit
    // their account name before the upgrade tightens the column constraints.
    await connection.query("UPDATE seller_verifications sv JOIN users u ON u.id=sv.user_id SET sv.business_name=COALESCE(NULLIF(sv.business_name,''),u.name), sv.contact_person=COALESCE(NULLIF(sv.contact_person,''),u.name) WHERE sv.business_name IS NULL OR sv.business_name='' OR sv.contact_person IS NULL OR sv.contact_person=''");
    const [sellerVerificationColumns] = await connection.query("SHOW COLUMNS FROM seller_verifications");
    for (const column of sellerVerificationColumns) {
      if (column.Field === "business_name" && column.Null === "YES") await connection.query("ALTER TABLE seller_verifications MODIFY COLUMN business_name VARCHAR(160) NOT NULL");
      if (column.Field === "contact_person" && column.Null === "YES") await connection.query("ALTER TABLE seller_verifications MODIFY COLUMN contact_person VARCHAR(120) NOT NULL");
    }

    const [productImageColumns] = await connection.query("SHOW COLUMNS FROM product_images");
    const [categoryColumns] = await connection.query("SHOW COLUMNS FROM categories");
    if (!categoryColumns.some((column) => column.Field === "image_url")) await connection.query("ALTER TABLE categories ADD COLUMN image_url MEDIUMTEXT NULL AFTER slug");
    const [bannerOrderRows] = await connection.query("SELECT id FROM home_banners ORDER BY display_order, created_at, id");
    for (let index = 0; index < bannerOrderRows.length; index += 1) await connection.execute("UPDATE home_banners SET display_order=? WHERE id=?", [index + 1, bannerOrderRows[index].id]);
    const productImageUrl = productImageColumns.find((column) => column.Field === "image_url");
    if (productImageUrl && !/mediumtext/i.test(productImageUrl.Type)) {
      await connection.query("ALTER TABLE product_images MODIFY COLUMN image_url MEDIUMTEXT NOT NULL");
    }

    const [productColumns] = await connection.query("SHOW COLUMNS FROM products");
    const productBrandColumn = productColumns.find((column) => column.Field === "brand");
    if (productBrandColumn && /varchar\((\d+)\)/i.test(productBrandColumn.Type) && Number(productBrandColumn.Type.match(/varchar\((\d+)\)/i)[1]) < 160) {
      await connection.query("ALTER TABLE products MODIFY COLUMN brand VARCHAR(160) NOT NULL");
    }
    const productStatus = productColumns.find((column) => column.Field === "status");
    if (productStatus && !productStatus.Type.includes("suspended")) {
      await connection.query("ALTER TABLE products MODIFY COLUMN status ENUM('draft','active','inactive','pending','suspended','deleted') NOT NULL DEFAULT 'active'");
    }
    if (!productColumns.some((column) => column.Field === "suspension_reason")) {
      await connection.query("ALTER TABLE products ADD COLUMN suspension_reason VARCHAR(500) NULL AFTER status");
    }
    if (!productColumns.some((column) => column.Field === "suspended_at")) {
      await connection.query("ALTER TABLE products ADD COLUMN suspended_at TIMESTAMP NULL AFTER suspension_reason");
    }
    if (!productColumns.some((column) => column.Field === "suspended_by")) await connection.query("ALTER TABLE products ADD COLUMN suspended_by BIGINT UNSIGNED NULL AFTER suspended_at");
    const [suspendedByConstraints] = await connection.query("SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND CONSTRAINT_NAME='fk_product_suspended_by'");
    if (!suspendedByConstraints.length) await connection.query("ALTER TABLE products ADD CONSTRAINT fk_product_suspended_by FOREIGN KEY (suspended_by) REFERENCES users(id) ON DELETE SET NULL");
    if (!productColumns.some((column) => column.Field === "company_id")) {
      await connection.query("ALTER TABLE products ADD COLUMN company_id BIGINT UNSIGNED NULL AFTER category_id");
      await connection.query("UPDATE products p JOIN companies co ON LOWER(co.company_name)=LOWER(p.brand) SET p.company_id=co.id WHERE p.company_id IS NULL");
    }
    const [companyProductConstraints] = await connection.query("SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='products' AND CONSTRAINT_NAME='fk_product_company'");
    if (!companyProductConstraints.length) await connection.query("ALTER TABLE products ADD CONSTRAINT fk_product_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL");
    const [companyProductIndexes] = await connection.query("SHOW INDEX FROM products");
    if (!companyProductIndexes.some((index) => index.Key_name === "idx_products_company")) await connection.query("CREATE INDEX idx_products_company ON products(company_id)");
    if (!productColumns.some((column) => column.Field === "availability")) {
      await connection.query("ALTER TABLE products ADD COLUMN availability ENUM('in_stock','low_stock','out_of_stock') NOT NULL DEFAULT 'in_stock' AFTER description");
    }
    const [productIndexes] = await connection.query("SHOW INDEX FROM products");
    const productIndexNames = new Set(productIndexes.map((index) => index.Key_name));
    if (!productIndexNames.has("idx_products_status_created")) await connection.query("CREATE INDEX idx_products_status_created ON products(status,created_at)");
    if (!productIndexNames.has("idx_products_analytics")) await connection.query("CREATE INDEX idx_products_analytics ON products(seller_id,category_id,company_id,created_at)");

    const [quotationColumns] = await connection.query("SHOW COLUMNS FROM quotation_requests");
    const quotationColumnNames = new Set(quotationColumns.map((column) => column.Field));
    const quotationDeliveryColumns = [
      ["customer_state", "VARCHAR(100) NULL"],
      ["customer_district", "VARCHAR(100) NULL"],
      ["customer_pincode", "VARCHAR(10) NULL"],
    ];
    for (const [column, definition] of quotationDeliveryColumns) {
      if (!quotationColumnNames.has(column)) await connection.query(`ALTER TABLE quotation_requests ADD COLUMN ${column} ${definition}`);
    }
    const quotationStatus = quotationColumns.find((column) => column.Field === "status");
    if (quotationStatus && (!quotationStatus.Type.includes("accepted") || !quotationStatus.Type.includes("declined"))) {
      await connection.query("ALTER TABLE quotation_requests MODIFY COLUMN status ENUM('pending','quoted','rejected','accepted','declined') NOT NULL DEFAULT 'pending'");
    }
    if (!quotationColumns.some((column) => column.Field === "customer_decided_at")) {
      await connection.query("ALTER TABLE quotation_requests ADD COLUMN customer_decided_at TIMESTAMP NULL AFTER responded_at");
    }
    const [quotationIndexes] = await connection.query("SHOW INDEX FROM quotation_requests");
    const quotationIndexNames = new Set(quotationIndexes.map((index) => index.Key_name));
    if (!quotationIndexNames.has("idx_quotation_status_created")) await connection.query("CREATE INDEX idx_quotation_status_created ON quotation_requests(status,created_at)");
    if (!quotationIndexNames.has("idx_quotation_analytics")) await connection.query("CREATE INDEX idx_quotation_analytics ON quotation_requests(product_id,seller_id,customer_id,created_at)");
    const [quotationBrandColumns] = await connection.query("SHOW COLUMNS FROM quotation_requests");
    const quotationBrand = quotationBrandColumns.find((column) => column.Field === "brand_snapshot");
    if (quotationBrand && /varchar\((\d+)\)/i.test(quotationBrand.Type) && Number(quotationBrand.Type.match(/varchar\((\d+)\)/i)[1]) < 160) await connection.query("ALTER TABLE quotation_requests MODIFY COLUMN brand_snapshot VARCHAR(160) NOT NULL");

    // Backfill profiles for accounts created before profile tables existed.
    const [customers] = await connection.query("SELECT id, name, email FROM users u WHERE role='Customer' AND NOT EXISTS (SELECT 1 FROM customer_profiles p WHERE p.user_id=u.id)");
    for (const customer of customers) {
      let customerId;
      do { customerId = `MBS-${Math.floor(100000 + Math.random() * 900000)}`; } while ((await connection.execute("SELECT 1 FROM customer_profiles WHERE customer_id=?", [customerId]))[0].length);
      await connection.execute("INSERT INTO customer_profiles (user_id, customer_id, customer_name, email, profile_completion) VALUES (?, ?, ?, ?, 25)", [customer.id, customerId, customer.name, customer.email]);
    }
    const [sellers] = await connection.query("SELECT u.id, u.name, u.email, u.status, sv.business_name, sv.gst_number, sv.verification_status FROM users u LEFT JOIN seller_verifications sv ON sv.user_id=u.id WHERE u.role='Seller' AND NOT EXISTS (SELECT 1 FROM seller_profiles p WHERE p.user_id=u.id)");
    for (const seller of sellers) {
      let sellerId;
      do { sellerId = `MBS-${Math.floor(100000 + Math.random() * 900000)}`; } while ((await connection.execute("SELECT 1 FROM seller_profiles WHERE seller_id=?", [sellerId]))[0].length);
      await connection.execute("INSERT INTO seller_profiles (user_id, seller_id, seller_name, email, company_name, gst, verification_status, profile_completion) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [seller.id, sellerId, seller.name, seller.email, seller.business_name || null, seller.gst_number || null, seller.verification_status || (seller.status === "Verified" ? "Verified" : "Pending"), seller.business_name && seller.gst_number ? 42 : 18]);
    }
    await connection.query(`INSERT IGNORE INTO seller_settings (seller_id) SELECT id FROM users WHERE role='Seller'`);
    await connection.query(`INSERT IGNORE INTO customer_settings (customer_id) SELECT id FROM users WHERE role='Customer'`);
    await connection.query(`INSERT IGNORE INTO support_profiles (user_id,support_id) SELECT id,CONCAT('MBS-SUP-',LPAD(id,6,'0')) FROM users WHERE role='Support'`);
  } finally {
    connection.release();
  }
}

module.exports = { migrate };
