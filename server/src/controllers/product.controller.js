const { pool } = require("../config/database");
const ApiError = require("../utils/api-error");
const categoryService = require("../services/category.service");
const productService = require("../services/product.service");

const MAX_IMAGE_BYTES = 200 * 1024;
const MAX_PRODUCT_IMAGES = 8;
const allowedImageMimes = new Set(["image/png", "image/jpeg", "image/webp"]);
const positiveInt = (value, fallback, max) => {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) && number > 0 ? Math.min(number, max) : fallback;
};
const baseSelect = "SELECT p.id,p.product_code AS productCode,p.category_id AS categoryId,p.company_id AS companyId,p.manufacturer_authorization_id AS manufacturerAuthorizationId,p.product_name AS productName,p.brand,p.description,p.availability,p.status,p.suspension_reason AS suspensionReason,p.suspended_at AS suspendedAt,p.views,p.enquiries,p.created_at AS createdAt,p.updated_at AS updatedAt,c.name AS categoryName,CASE WHEN co.id IS NULL THEN NULL ELSE CONCAT('/companies/',co.id,'/logo') END AS companyLogoUrl,(SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY is_primary DESC,sort_order LIMIT 1) imageUrl FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN companies co ON co.id=p.company_id";
const availabilityValue = value => {
  const normalized=String(value||"in_stock").trim();
  if(!["in_stock","low_stock","out_of_stock"].includes(normalized))throw new ApiError(400,"Invalid product availability.","INVALID_AVAILABILITY");
  return normalized;
};

async function selectedCompany(companyId, connection = pool) {
  const id = positiveInt(companyId, 0, Number.MAX_SAFE_INTEGER);
  if (!id) throw new ApiError(400, "Brand/company is required.", "COMPANY_REQUIRED");
  const [rows] = await connection.execute("SELECT id,company_name AS companyName FROM companies WHERE id=? LIMIT 1", [id]);
  if (!rows[0]) throw new ApiError(400, "Select a valid brand/company.", "INVALID_COMPANY");
  return rows[0];
}

async function approvedBrand(authorizationId, sellerId, connection) {
  const id = positiveInt(authorizationId, 0, Number.MAX_SAFE_INTEGER);
  if (!id) throw new ApiError(400, "Choose a brand with approved seller authorization.", "BRAND_AUTHORIZATION_REQUIRED");
  const [rows] = await connection.execute(`SELECT a.id authorizationId,COALESCE(co.id,ec.id) companyId,
      COALESCE(co.company_name,mp.company_name,ec.company_name,a.external_manufacturer_name) brandName
    FROM seller_manufacturer_authorizations a LEFT JOIN manufacturer_profiles mp ON mp.user_id=a.manufacturer_user_id
    LEFT JOIN companies co ON co.manufacturer_user_id=a.manufacturer_user_id
    LEFT JOIN companies ec ON a.request_type='External' AND LOWER(ec.company_name)=LOWER(a.external_manufacturer_name)
    WHERE a.id=? AND a.seller_id=? AND a.status='Approved' LIMIT 1`, [id, sellerId]);
  if (!rows[0]) throw new ApiError(403, "This brand has no active approval for your seller account.", "BRAND_NOT_AUTHORIZED");
  return rows[0];
}

function productImage(value, required = false) {
  if (!value) {
    if (required) throw new ApiError(400, "Product image is required.", "PRODUCT_IMAGE_REQUIRED");
    return null;
  }
  if (typeof value !== "string") throw new ApiError(400, "Invalid product image.", "INVALID_PRODUCT_IMAGE");
  const match = value.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match || !allowedImageMimes.has(match[1])) throw new ApiError(400, "Product image must be a PNG, JPEG, or WebP image.", "INVALID_PRODUCT_IMAGE_TYPE");
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) throw new ApiError(400, "Product image must be 200 KB or smaller.", "PRODUCT_IMAGE_TOO_LARGE");
  const valid = match[1] === "image/png"
    ? buffer.subarray(0, 4).toString("hex") === "89504e47"
    : match[1] === "image/jpeg"
      ? buffer.subarray(0, 3).toString("hex") === "ffd8ff"
      : buffer.subarray(0, 4).toString() === "RIFF" && buffer.subarray(8, 12).toString() === "WEBP";
  if (!valid) throw new ApiError(400, "The selected product image is invalid.", "INVALID_PRODUCT_IMAGE");
  return value;
}

function productImages(values, legacyImage, required = false) {
  if (values !== undefined && !Array.isArray(values)) throw new ApiError(400, "Product images must be submitted as a list.", "INVALID_PRODUCT_IMAGES");
  const input = values !== undefined ? values : legacyImage ? [legacyImage] : [];
  if (input.length > MAX_PRODUCT_IMAGES) throw new ApiError(400, `Choose no more than ${MAX_PRODUCT_IMAGES} product images.`, "TOO_MANY_PRODUCT_IMAGES");
  if (!input.length && required) throw new ApiError(400, "At least one product image is required.", "PRODUCT_IMAGE_REQUIRED");
  return input.map(value => productImage(value, true));
}

async function saveProductImages(connection, productId, images) {
  for (let index = 0; index < images.length; index += 1) {
    await connection.execute(
      "INSERT INTO product_images (product_id,image_url,is_primary,sort_order) VALUES (?,?,?,?)",
      [productId, images[index], index === 0, index]
    );
  }
}

async function categoryAndAttributes(categoryId, input, connection = pool) {
  const [rows] = await connection.execute("SELECT id,name,status FROM categories WHERE id=? LIMIT 1", [categoryId]);
  if (!rows[0]) throw new ApiError(404, "Category not found.", "CATEGORY_NOT_FOUND");
  if (rows[0].status !== "active") throw new ApiError(400, "Products cannot be added to an inactive category.", "CATEGORY_INACTIVE");
  const fields = await categoryService.fields(categoryId, connection);
  return { category: rows[0], attributes: productService.validateAttributes(fields, input) };
}

async function owned(id, sellerId, connection = pool, lock = false) {
  const [rows] = await connection.execute(`SELECT * FROM products WHERE id=? AND seller_id=? AND status<>'deleted'${lock ? " FOR UPDATE" : ""}`, [id, sellerId]);
  if (!rows[0]) throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
  return rows[0];
}

exports.list = async (req, res) => {
  const page = positiveInt(req.query.page, 1, 100000), limit = positiveInt(req.query.limit, 20, 100), offset = (page - 1) * limit;
  const conditions = ["p.seller_id=?", "p.status<>'deleted'"], params = [req.user.id];
  if (req.query.search?.trim()) { conditions.push("(p.product_name LIKE ? OR p.brand LIKE ? OR c.name LIKE ? OR p.product_code LIKE ?)"); params.push(...Array(4).fill(`%${req.query.search.trim()}%`)); }
  if (req.query.categoryId) { conditions.push("p.category_id=?"); params.push(req.query.categoryId); }
  if (["active", "pending", "draft", "inactive", "suspended"].includes(req.query.status)) { conditions.push("p.status=?"); params.push(req.query.status); }
  if (req.query.brand?.trim()) { conditions.push("p.brand=?"); params.push(req.query.brand.trim()); }
  const where = conditions.join(" AND "), orders = { oldest: "p.created_at ASC", az: "p.product_name ASC", newest: "p.created_at DESC" }, order = orders[req.query.sort] || orders.newest;
  const [[count]] = await pool.execute(`SELECT COUNT(*) total FROM products p JOIN categories c ON c.id=p.category_id WHERE ${where}`, params);
  const [rows] = await pool.execute(`${baseSelect} WHERE ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, params);
  const [[stats]] = await pool.execute("SELECT COUNT(*) totalProducts,SUM(status='active') activeProducts,SUM(status='pending') pendingProducts,SUM(status='draft') draftProducts,SUM(status='suspended') suspendedProducts FROM products WHERE seller_id=? AND status<>'deleted'", [req.user.id]);
  const [brands] = await pool.execute("SELECT DISTINCT brand FROM products WHERE seller_id=? AND status<>'deleted' ORDER BY brand", [req.user.id]);
  const totalRecords = Number(count.total);
  res.json({ data: rows, stats: Object.fromEntries(Object.entries(stats).map(([key, value]) => [key, Number(value || 0)])), brands: brands.map((item) => item.brand), currentPage: page, totalPages: Math.max(1, Math.ceil(totalRecords / limit)), totalRecords, limit });
};

exports.one = async (req, res) => {
  await owned(req.params.id, req.user.id);
  const [rows] = await pool.execute(`${baseSelect} WHERE p.id=? AND p.seller_id=?`, [req.params.id, req.user.id]);
  const [attributes] = await pool.execute("SELECT field_key AS fieldKey,field_label AS fieldLabel,field_value AS fieldValue FROM product_attributes WHERE product_id=? ORDER BY id", [req.params.id]);
  const [images] = await pool.execute("SELECT id,image_url AS imageUrl,is_primary AS isPrimary,sort_order AS sortOrder FROM product_images WHERE product_id=? ORDER BY is_primary DESC,sort_order", [req.params.id]);
  const [documents] = await pool.execute("SELECT id,document_type AS documentType,file_url AS fileUrl,file_name AS fileName FROM product_documents WHERE product_id=?", [req.params.id]);
  res.json({ product: { ...rows[0], attributes: Object.fromEntries(attributes.map((item) => [item.fieldKey, item.fieldValue])), attributeDetails: attributes, images, documents } });
};

exports.create = async (req, res) => {
  const categoryId = positiveInt(req.body.categoryId, 0, Number.MAX_SAFE_INTEGER);
  if (!categoryId) throw new ApiError(400, "Category is required.", "CATEGORY_REQUIRED");
  const productName = productService.text(req.body.productName, "Product name", 2, 180), description = productService.text(req.body.description, "Description", 10, 5000), availability=availabilityValue(req.body.availability), images = productImages(req.body.images, req.body.image, true);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const brand = await approvedBrand(req.body.manufacturerAuthorizationId, req.user.id, connection);
    const { attributes } = await categoryAndAttributes(categoryId, req.body.attributes, connection);
    const [duplicates] = await connection.execute("SELECT id FROM products WHERE seller_id=? AND category_id=? AND LOWER(product_name)=LOWER(?) AND status<>'deleted' LIMIT 1", [req.user.id, categoryId, productName]);
    if (duplicates[0]) throw new ApiError(409, "You already have a product with this name in this category.", "DUPLICATE_PRODUCT");
    const temporaryCode = `TMP-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const [result] = await connection.execute("INSERT INTO products (product_code,seller_id,category_id,company_id,manufacturer_authorization_id,product_name,brand,description,availability,status) VALUES (?,?,?,?,?,?,?, ?,?,'active')", [temporaryCode, req.user.id, categoryId, brand.companyId, brand.authorizationId, productName, brand.brandName, description, availability]);
    const code = `PRD-${String(result.insertId).padStart(6, "0")}`;
    await connection.execute("UPDATE products SET product_code=? WHERE id=?", [code, result.insertId]);
    for (const item of attributes) await connection.execute("INSERT INTO product_attributes (product_id,field_key,field_label,field_value) VALUES (?,?,?,?)", [result.insertId, item.key, item.label, item.value]);
    await saveProductImages(connection, result.insertId, images);
    await connection.commit();
    res.status(201).json({ message: "Product created successfully.", product: { id: result.insertId, productCode: code, categoryId, companyId: brand.companyId, manufacturerAuthorizationId: brand.authorizationId, productName, brand: brand.brandName, description, availability, status: "active" } });
  } catch (error) { await connection.rollback(); throw error; } finally { connection.release(); }
};

exports.update = async (req, res) => {
  const categoryId = positiveInt(req.body.categoryId, 0, Number.MAX_SAFE_INTEGER);
  if (!categoryId) throw new ApiError(400, "Category is required.", "CATEGORY_REQUIRED");
  const productName = productService.text(req.body.productName, "Product name", 2, 180), description = productService.text(req.body.description, "Description", 10, 5000), availability=availabilityValue(req.body.availability), status = req.body.status || "active", images = req.body.images !== undefined || req.body.image ? productImages(req.body.images, req.body.image) : null;
  const addImages = req.body.addImages !== undefined ? productImages(req.body.addImages, undefined) : [];
  if (req.body.removeImageIds !== undefined && !Array.isArray(req.body.removeImageIds)) throw new ApiError(400, "Removed product photos must be submitted as a list.", "INVALID_PRODUCT_IMAGE_REMOVALS");
  const removeImageIds = [...new Set((req.body.removeImageIds || []).map(value => positiveInt(value, 0, Number.MAX_SAFE_INTEGER)))];
  if (removeImageIds.some(id => !id)) throw new ApiError(400, "Invalid product photo removal.", "INVALID_PRODUCT_IMAGE_REMOVALS");
  if (!["active", "inactive", "draft"].includes(status)) throw new ApiError(400, "Invalid product status.", "INVALID_STATUS");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const currentProduct = await owned(req.params.id, req.user.id, connection, true);
    if (currentProduct.status === "suspended") throw new ApiError(403, "This product is suspended by an administrator and cannot be edited.", "PRODUCT_SUSPENDED");
    let brand;
    if (req.body.manufacturerAuthorizationId) brand = await approvedBrand(req.body.manufacturerAuthorizationId, req.user.id, connection);
    else if (currentProduct.manufacturer_authorization_id) brand = await approvedBrand(currentProduct.manufacturer_authorization_id, req.user.id, connection);
    else {
      if (Number(req.body.companyId) !== Number(currentProduct.company_id)) throw new ApiError(403, "Approval is required before changing this product to another brand.", "BRAND_AUTHORIZATION_REQUIRED");
      const company = await selectedCompany(req.body.companyId, connection);
      brand = { companyId: company.id, authorizationId: null, brandName: company.companyName };
    }
    if (req.body.manufacturerAuthorizationId && req.body.companyId && Number(req.body.companyId) !== Number(brand.companyId || 0)) throw new ApiError(400, "Brand and manufacturer authorization do not match.", "BRAND_AUTHORIZATION_MISMATCH");
    const { attributes } = await categoryAndAttributes(categoryId, req.body.attributes, connection);
    const [duplicates] = await connection.execute("SELECT id FROM products WHERE seller_id=? AND category_id=? AND LOWER(product_name)=LOWER(?) AND id<>? AND status<>'deleted' LIMIT 1", [req.user.id, categoryId, productName, req.params.id]);
    if (duplicates[0]) throw new ApiError(409, "You already have a product with this name in this category.", "DUPLICATE_PRODUCT");
    await connection.execute("UPDATE products SET category_id=?,company_id=?,manufacturer_authorization_id=?,product_name=?,brand=?,description=?,availability=?,status=? WHERE id=?", [categoryId, brand.companyId, brand.authorizationId, productName, brand.brandName, description, availability, status, req.params.id]);
    await connection.execute("DELETE FROM product_attributes WHERE product_id=?", [req.params.id]);
    for (const item of attributes) await connection.execute("INSERT INTO product_attributes (product_id,field_key,field_label,field_value) VALUES (?,?,?,?)", [req.params.id, item.key, item.label, item.value]);
    if (req.body.addImages !== undefined || req.body.removeImageIds !== undefined) {
      const [currentImages] = await connection.execute("SELECT id,is_primary FROM product_images WHERE product_id=? ORDER BY is_primary DESC,sort_order,id FOR UPDATE", [req.params.id]);
      const currentIds = new Set(currentImages.map(image => Number(image.id)));
      if (removeImageIds.some(imageId => !currentIds.has(imageId))) throw new ApiError(400, "A selected photo could not be found on this product.", "PRODUCT_IMAGE_NOT_FOUND");
      const remainingImages = currentImages.filter(image => !removeImageIds.includes(Number(image.id)));
      if (remainingImages.length + addImages.length > MAX_PRODUCT_IMAGES) throw new ApiError(400, `A product can have no more than ${MAX_PRODUCT_IMAGES} photos.`, "TOO_MANY_PRODUCT_IMAGES");
      if (!remainingImages.length && !addImages.length) throw new ApiError(400, "Keep at least one product photo.", "PRODUCT_IMAGE_REQUIRED");
      if (removeImageIds.length) await connection.execute(`DELETE FROM product_images WHERE product_id=? AND id IN (${removeImageIds.map(() => "?").join(",")})`, [req.params.id, ...removeImageIds]);
      if (remainingImages.length && removeImageIds.length) {
        await connection.execute("UPDATE product_images SET is_primary=FALSE WHERE product_id=?", [req.params.id]);
        await connection.execute("UPDATE product_images SET is_primary=TRUE WHERE id=? AND product_id=?", [remainingImages[0].id, req.params.id]);
      }
      const [sortRows] = await connection.execute("SELECT COALESCE(MAX(sort_order),-1) maxSortOrder FROM product_images WHERE product_id=?", [req.params.id]);
      for (let index = 0; index < addImages.length; index += 1) {
        const makePrimary = remainingImages.length === 0 && index === 0;
        await connection.execute("INSERT INTO product_images (product_id,image_url,is_primary,sort_order) VALUES (?,?,?,?)", [req.params.id, addImages[index], makePrimary, Number(sortRows[0].maxSortOrder) + index + 1]);
      }
    } else if (images?.length) { await connection.execute("DELETE FROM product_images WHERE product_id=?", [req.params.id]); await saveProductImages(connection, req.params.id, images); }
    await connection.commit();
    res.json({ message: "Product updated successfully." });
  } catch (error) { await connection.rollback(); throw error; } finally { connection.release(); }
};

exports.remove = async (req, res) => {
  const [result] = await pool.execute("UPDATE products SET status='deleted' WHERE id=? AND seller_id=? AND status<>'deleted'", [req.params.id, req.user.id]);
  if (!result.affectedRows) throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
  res.json({ message: "Product deleted successfully." });
};
