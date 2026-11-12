const { pool } = require("../config/database");
const ApiError = require("../utils/api-error");

const integer = (value, fallback, max = 100) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
};

exports.list = async (req, res) => {
  const page = integer(req.query.page, 1, 100000), limit = integer(req.query.limit, 20), offset = (page - 1) * limit;
  const where = ["p.status='active'", "COALESCE(ss.show_products,TRUE)=TRUE"], params = [];
  const searchText = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 120) : "";
  const searchTerms = [...new Set(searchText.toLocaleLowerCase().match(/[\p{L}\p{N}-]+/gu) || [])].slice(0, 8);
  const escapeLike = value => value.replace(/[!%_]/g, character => `!${character}`);
  if (req.query.categoryId) { const values=String(req.query.categoryId).split(",").map(value=>integer(value,0,Number.MAX_SAFE_INTEGER)).filter(Boolean); if(values.length){where.push(`p.category_id IN (${values.map(()=>"?").join(",")})`);params.push(...values);} }
  const requestedBrand=req.query.brand||req.query.company;
  if (requestedBrand) { const values=String(requestedBrand).split(",").map(v=>v.trim()).filter(Boolean); if(values.length){where.push(`p.brand IN (${values.map(()=>"?").join(",")})`);params.push(...values);} }
  if (searchTerms.length) {
    const termConditions = searchTerms.map(() => `(p.product_name LIKE ? ESCAPE '!' OR p.brand LIKE ? ESCAPE '!' OR p.product_code LIKE ? ESCAPE '!' OR p.description LIKE ? ESCAPE '!' OR c.name LIKE ? ESCAPE '!' OR sp.company_name LIKE ? ESCAPE '!' OR EXISTS (SELECT 1 FROM product_attributes pa WHERE pa.product_id=p.id AND (pa.field_label LIKE ? ESCAPE '!' OR pa.field_value LIKE ? ESCAPE '!')))`);
    where.push(`(${termConditions.join(" AND ")})`);
    for (const term of searchTerms) { const value = `%${escapeLike(term)}%`; params.push(value,value,value,value,value,value,value,value); }
  }
  const reserved=new Set(["page","limit","categoryId","brand","company","search","sort"]);
  for(const [key, raw] of Object.entries(req.query)) if(!reserved.has(key) && /^[a-zA-Z0-9_]{1,80}$/.test(key)) {
    const values=String(raw).split(",").map(v=>v.trim()).filter(Boolean); if(!values.length)continue;
    where.push(`EXISTS (SELECT 1 FROM product_attributes pa WHERE pa.product_id=p.id AND pa.field_key=? AND pa.field_value IN (${values.map(()=>"?").join(",")}))`); params.push(key,...values);
  }
  const clause=where.join(" AND "), orders={newest:"p.created_at DESC",oldest:"p.created_at ASC",az:"p.product_name ASC",za:"p.product_name DESC"}, order=orders[req.query.sort]||orders.newest;
  const from="FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN seller_profiles sp ON sp.user_id=p.seller_id LEFT JOIN seller_settings ss ON ss.seller_id=p.seller_id LEFT JOIN companies co ON co.id=p.company_id";
  const [[count]]=await pool.execute(`SELECT COUNT(*) total ${from} WHERE ${clause}`,params);
  const rank = searchTerms.length ? "CASE WHEN LOWER(p.product_name)=LOWER(?) THEN 0 WHEN LOWER(p.product_code)=LOWER(?) THEN 1 WHEN LOWER(p.brand)=LOWER(?) THEN 2 WHEN p.product_name LIKE ? ESCAPE '!' THEN 3 WHEN p.brand LIKE ? ESCAPE '!' THEN 4 ELSE 5 END, " : "";
  const rankParams = searchTerms.length ? [searchText,searchText,searchText,`${escapeLike(searchText)}%`,`${escapeLike(searchText)}%`] : [];
  const [rows]=await pool.execute(`SELECT p.id,p.product_code AS productCode,p.product_name AS productName,p.brand,p.description,CASE WHEN COALESCE(ss.show_availability,TRUE) THEN p.availability ELSE NULL END AS availability,c.id AS categoryId,c.name AS categoryName,COALESCE(sp.company_name,'Seller') AS sellerCompany,CASE WHEN co.id IS NULL THEN NULL ELSE CONCAT('/companies/',co.id,'/logo') END AS companyLogoUrl,(SELECT image_url FROM product_images WHERE product_id=p.id ORDER BY is_primary DESC,sort_order LIMIT 1) AS imageUrl ${from} WHERE ${clause} ORDER BY ${rank}${order} LIMIT ${limit} OFFSET ${offset}`,[...params,...rankParams]);
  const ids=rows.map(row=>row.id); let imageRows=[];
  if(ids.length)[imageRows]=await pool.execute(`SELECT product_id productId,image_url imageUrl FROM product_images WHERE product_id IN (${ids.map(()=>"?").join(",")}) ORDER BY product_id,is_primary DESC,sort_order,id`,ids);
  const imagesByProduct=new Map(); for(const item of imageRows){if(!imagesByProduct.has(item.productId))imagesByProduct.set(item.productId,[]);imagesByProduct.get(item.productId).push(item.imageUrl);}
  let attributes=[];
  if(ids.length)[attributes]=await pool.execute(`SELECT product_id AS productId,field_key AS fieldKey,field_label AS fieldLabel,field_value AS fieldValue FROM product_attributes WHERE product_id IN (${ids.map(()=>"?").join(",")}) ORDER BY id`,ids);
  const byProduct=new Map(); for(const attribute of attributes){if(!byProduct.has(attribute.productId))byProduct.set(attribute.productId,[]);byProduct.get(attribute.productId).push(attribute);}
  const total=Number(count.total);
  res.json({products:rows.map(row=>({...row,images:imagesByProduct.get(row.id)||[],attributes:byProduct.get(row.id)||[]})),pagination:{currentPage:page,totalPages:Math.max(1,Math.ceil(total/limit)),totalProducts:total,limit}});
};

exports.filters = async (req,res) => {
  const categoryIds=String(req.query.categoryId||"").split(",").map(value=>integer(value,0,Number.MAX_SAFE_INTEGER)).filter(Boolean);
  const params=[], filter=categoryIds.length?` AND p.category_id IN (${categoryIds.map(()=>"?").join(",")})`:""; params.push(...categoryIds);
  const [categories]=await pool.execute("SELECT id,name,slug FROM categories WHERE status='active' ORDER BY name");
  const [companies]=await pool.execute(`SELECT DISTINCT co.id,co.company_name AS companyName,CONCAT('/companies/',co.id,'/logo') AS logoUrl FROM products p JOIN companies co ON co.id=p.company_id LEFT JOIN seller_settings ss ON ss.seller_id=p.seller_id WHERE p.status='active' AND COALESCE(ss.show_products,TRUE)=TRUE${filter} ORDER BY co.company_name`,params);
  const attributes=categoryIds.length?(await pool.execute(`SELECT pa.field_key AS fieldKey,MAX(pa.field_label) AS fieldLabel,pa.field_value AS fieldValue FROM product_attributes pa JOIN products p ON p.id=pa.product_id LEFT JOIN seller_settings ss ON ss.seller_id=p.seller_id WHERE p.status='active' AND COALESCE(ss.show_products,TRUE)=TRUE${filter} GROUP BY pa.field_key,pa.field_value ORDER BY fieldLabel,fieldValue`,params))[0]:[];
  const grouped={}; for(const item of attributes){grouped[item.fieldKey]??={label:item.fieldLabel,values:[]};grouped[item.fieldKey].values.push(item.fieldValue);}
  res.json({categories,brands:companies,attributes:grouped});
};

exports.recordView = async (req, res) => {
  const productId = integer(req.params.id, 0, Number.MAX_SAFE_INTEGER);
  if (!productId) {
    throw new ApiError(400, "Invalid product ID.", "INVALID_PRODUCT_ID");
  }

  const connection = await pool.getConnection();
  let result;
  try {
    await connection.beginTransaction();
    [result] = await connection.execute(`
      UPDATE products
      SET views = views + 1
      WHERE id = ? AND status = 'active' AND NOT EXISTS (SELECT 1 FROM seller_settings ss WHERE ss.seller_id=products.seller_id AND ss.show_products=FALSE)
    `, [productId]);

    if (!result.affectedRows) throw new ApiError(404, "Product not found.", "PRODUCT_NOT_FOUND");
    await connection.execute(`
      INSERT INTO customer_product_views (customer_id,product_id)
      VALUES (?,?)
      ON DUPLICATE KEY UPDATE view_count=view_count+1,last_viewed_at=CURRENT_TIMESTAMP
    `, [req.user.id, productId]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  const [[product]] = await pool.execute(
    "SELECT views FROM products WHERE id = ? LIMIT 1",
    [productId]
  );

  res.json({
    message: "Product view recorded.",
    productId,
    views: Number(product.views),
    viewedBy: req.user.id,
  });
};
