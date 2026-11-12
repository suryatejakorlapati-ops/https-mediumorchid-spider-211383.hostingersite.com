const { pool } = require("../config/database");

const safeLimit = Number.parseInt(process.env.SEARCH_SUGGESTION_MAX_RESULTS, 10);
const MAX_RESULTS = Number.isFinite(safeLimit) ? Math.max(3, Math.min(safeLimit, 30)) : 12;

function escapeLike(value) {
  return value.replace(/[!%_]/g, character => `!${character}`);
}

async function suggestions(query, requestedLimit) {
  const limit = Number.isInteger(requestedLimit) ? Math.max(1, Math.min(requestedLimit, MAX_RESULTS)) : MAX_RESULTS;
  const pattern = `%${escapeLike(query)}%`;
  const sql = `
    SELECT results.id, results.name, results.type, results.subtitle, results.imageUrl
    FROM (
      SELECT CONCAT('manufacturer:', mp.manufacturer_id) AS id,
        COALESCE(NULLIF(co.company_name, ''), mp.company_name) AS name,
        'Manufacturer' AS type,
        mp.manufacturer_category AS subtitle,
        CASE WHEN co.id IS NULL THEN NULL ELSE CONCAT('/companies/', co.id, '/logo') END AS imageUrl
      FROM manufacturer_profiles mp
      JOIN users u ON u.id=mp.user_id AND u.role='Manufacturer' AND u.status='Verified'
      LEFT JOIN companies co ON co.manufacturer_user_id=mp.user_id
      WHERE LOWER(COALESCE(NULLIF(co.company_name, ''), mp.company_name)) LIKE LOWER(?) ESCAPE '!'
        OR LOWER(mp.company_name) LIKE LOWER(?) ESCAPE '!'
        OR LOWER(mp.manufacturer_category) LIKE LOWER(?) ESCAPE '!'
        OR LOWER(CAST(mp.product_categories AS CHAR)) LIKE LOWER(?) ESCAPE '!'

      UNION ALL

      SELECT CONCAT('company:', co.company_id) AS id,
        co.company_name AS name,
        'Manufacturer' AS type,
        'Marketplace manufacturer' AS subtitle,
        CONCAT('/companies/', co.id, '/logo') AS imageUrl
      FROM companies co
      WHERE co.manufacturer_user_id IS NULL
        AND LOWER(co.company_name) LIKE LOWER(?) ESCAPE '!'
        AND NOT EXISTS (
          SELECT 1 FROM manufacturer_profiles mp
          JOIN users u ON u.id=mp.user_id AND u.role='Manufacturer' AND u.status='Verified'
          WHERE LOWER(mp.company_name)=LOWER(co.company_name)
        )

      UNION ALL

      SELECT CONCAT('product:', p.id) AS id,
        p.product_name AS name,
        'Product' AS type,
        CONCAT_WS(' · ', NULLIF(p.brand, ''), c.name) AS subtitle,
        NULL AS imageUrl
      FROM products p
      JOIN categories c ON c.id=p.category_id AND c.status='active'
      LEFT JOIN seller_settings ss ON ss.seller_id=p.seller_id
      WHERE p.status='active' AND COALESCE(ss.show_products, TRUE)=TRUE
        AND (
          LOWER(p.product_name) LIKE LOWER(?) ESCAPE '!'
          OR LOWER(p.brand) LIKE LOWER(?) ESCAPE '!'
          OR LOWER(p.product_code) LIKE LOWER(?) ESCAPE '!'
          OR LOWER(p.description) LIKE LOWER(?) ESCAPE '!'
          OR LOWER(c.name) LIKE LOWER(?) ESCAPE '!'
          OR EXISTS (
            SELECT 1 FROM product_attributes pa
            WHERE pa.product_id=p.id
              AND (LOWER(pa.field_label) LIKE LOWER(?) ESCAPE '!'
                OR LOWER(pa.field_value) LIKE LOWER(?) ESCAPE '!')
          )
        )

      UNION ALL

      SELECT CONCAT('category:', c.id) AS id,
        c.name AS name,
        'Category' AS type,
        'Product category' AS subtitle,
        NULL AS imageUrl
      FROM categories c
      WHERE c.status='active' AND LOWER(c.name) LIKE LOWER(?) ESCAPE '!'
    ) results
    WHERE results.name IS NOT NULL AND TRIM(results.name)<>''
    ORDER BY CONVERT(results.name USING utf8mb4) COLLATE utf8mb4_unicode_ci ASC,
      results.type ASC, results.id ASC
    LIMIT ${limit}`;
  const params = [
    pattern, pattern, pattern, pattern,
    pattern,
    pattern, pattern, pattern, pattern, pattern, pattern, pattern,
    pattern,
  ];
  const [rows] = await pool.execute(sql, params);
  return rows;
}

module.exports = { suggestions, MAX_RESULTS };
