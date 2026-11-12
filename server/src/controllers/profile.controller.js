const { pool } = require("../config/database");
const ApiError = require("../utils/api-error");
const { completion, validateProfile, mapProfile } = require("../services/profile.service");

function config(role) {
  return role === "Seller"
    ? { table: "seller_profiles", name: "seller_name", id: "seller_id", fields: { sellerName: "seller_name", email: "email", phoneNumber: "phone_number", address: "address", state: "state", district: "district", area: "area", landmark: "landmark", companyName: "company_name", businessEmail: "business_email", gst: "gst", website: "website", verificationStatus: "verification_status" } }
    : { table: "customer_profiles", name: "customer_name", id: "customer_id", fields: { customerName: "customer_name", email: "email", phoneNumber: "phone_number", address: "address", state: "state", district: "district", area: "area", landmark: "landmark" } };
}

async function getForUser(role, userId) {
  const c = config(role); const [rows] = await pool.execute(`SELECT p.*, u.status FROM ${c.table} p JOIN users u ON u.id=p.user_id WHERE p.user_id=? LIMIT 1`, [userId]);
  if (!rows[0]) throw new ApiError(404, `${role} profile not found.`, "PROFILE_NOT_FOUND");
  return rows[0];
}

exports.getCustomer = async (req, res) => res.json({ profile: mapProfile(await getForUser("Customer", req.user.id), "Customer") });
exports.getSeller = async (req, res) => res.json({ profile: mapProfile(await getForUser("Seller", req.user.id), "Seller") });

function manufacturerCompletion(profile) { const fields=["company_name","company_email","contact_number","manufacturer_category","product_categories"];const filled=fields.filter(field=>String(profile[field]||"").trim()).length;return Math.round(filled/fields.length*100); }
function mapManufacturer(row) { let products=[];try{products=Array.isArray(row.product_categories)?row.product_categories:JSON.parse(row.product_categories||"[]")}catch{}return {manufacturerId:row.manufacturer_id,companyName:row.company_name,companyEmail:row.company_email,contactNumber:row.contact_number,websiteUrl:row.website_url,establishmentYear:row.establishment_year,manufacturerCategory:row.manufacturer_category,productCategories:products,companyDescription:row.company_description,address:row.address,state:row.state,district:row.district,pincode:row.pincode,createdAt:row.created_at,updatedAt:row.updated_at,profileCompletion:manufacturerCompletion(row)}; }
async function getManufacturerForUser(userId) { const [rows]=await pool.execute("SELECT * FROM manufacturer_profiles WHERE user_id=? LIMIT 1",[userId]);if(!rows[0])throw new ApiError(404,"Manufacturer profile not found.","PROFILE_NOT_FOUND");return rows[0]; }
exports.getManufacturer=async(_req,res)=>res.json({profile:mapManufacturer(await getManufacturerForUser(_req.user.id))});
exports.updateManufacturer=async(req,res)=>{const allowed={companyName:"company_name",companyEmail:"company_email",contactNumber:"contact_number",websiteUrl:"website_url",establishmentYear:"establishment_year",manufacturerCategory:"manufacturer_category",productCategories:"product_categories",companyDescription:"company_description",address:"address",state:"state",district:"district",pincode:"pincode"};const data={};for(const [key,column] of Object.entries(allowed))if(Object.hasOwn(req.body,key))data[key]=req.body[key];if(!Object.keys(data).length)throw new ApiError(400,"No profile fields were provided.","NO_CHANGES");const stringFields=["companyName","companyEmail","contactNumber","websiteUrl","manufacturerCategory","companyDescription","address","state","district","pincode"];for(const key of stringFields)if(key in data){if(typeof data[key]!=="string")throw new ApiError(400,"Profile fields must be text.","INVALID_FIELD");data[key]=data[key].trim()||null;}if("companyName" in data&&(!data.companyName||data.companyName.length>160))throw new ApiError(400,"Company name must be between 2 and 160 characters.","INVALID_NAME");if("companyEmail" in data&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(data.companyEmail||""))throw new ApiError(400,"Enter a valid email address.","INVALID_EMAIL");if("contactNumber" in data&&!/^[6-9]\\d{9}$/.test(data.contactNumber||""))throw new ApiError(400,"Enter a valid 10-digit Indian mobile number.","INVALID_PHONE");if("manufacturerCategory" in data&&(!data.manufacturerCategory||data.manufacturerCategory.length>120))throw new ApiError(400,"Manufacturer category is required.","INVALID_CATEGORY");if(data.websiteUrl)try{const url=new URL(data.websiteUrl);if(!["http:","https:"].includes(url.protocol))throw Error()}catch{throw new ApiError(400,"Enter a valid website URL.","INVALID_WEBSITE")}if("productCategories" in data&&(!Array.isArray(data.productCategories)||!data.productCategories.length||data.productCategories.some(item=>!["Solar Panels","Inverters","Batteries","Solar Mounting Structures","Solar Cables","Other Solar Equipment"].includes(item))))throw new ApiError(400,"Choose valid product categories.","INVALID_CATEGORIES");if(data.establishmentYear!=null&&(!Number.isInteger(Number(data.establishmentYear))||data.establishmentYear<1800||data.establishmentYear>new Date().getFullYear()))throw new ApiError(400,"Enter a valid establishment year.","INVALID_YEAR");if(data.pincode&&!/^\\d{6}$/.test(data.pincode))throw new ApiError(400,"Enter a valid 6-digit PIN code.","INVALID_PINCODE");const fields=Object.entries(data);const sets=fields.map(([key])=>`${allowed[key]}=?`);const values=fields.map(([key,value])=>key==="productCategories"?JSON.stringify(value):value);const connection=await pool.getConnection();try{await connection.beginTransaction();await connection.execute(`UPDATE manufacturer_profiles SET ${sets.join(", ")} WHERE user_id=?`,[...values,req.user.id]);if(data.companyName||data.companyEmail){const userSets=[],userValues=[];if(data.companyName){userSets.push("name=?");userValues.push(data.companyName)}if(data.companyEmail){userSets.push("email=?");userValues.push(data.companyEmail)}userValues.push(req.user.id);await connection.execute(`UPDATE users SET ${userSets.join(", ")} WHERE id=?`,userValues)}await connection.commit()}catch(error){await connection.rollback();if(error.code==="ER_DUP_ENTRY")throw new ApiError(409,"Email is already in use.","DUPLICATE_EMAIL");throw error}finally{connection.release()}res.json({message:"Profile updated successfully.",profile:mapManufacturer(await getManufacturerForUser(req.user.id))});};

function updateSelf(role) { return async (req, res) => {
  const c = config(role); const data = validateProfile(req.body, role); delete data.verificationStatus; delete data.status;
  const entries = Object.entries(data).filter(([key]) => c.fields[key]);
  if (!entries.length) throw new ApiError(400, "No profile fields were provided.", "NO_CHANGES");
  const current = await getForUser(role, req.user.id); const merged = { ...current };
  for (const [key, value] of entries) merged[c.fields[key]] = value;
  const { profileCompletion } = completion(merged, role);
  const connection = await pool.getConnection();
  try { await connection.beginTransaction();
    const assignments = entries.map(([key]) => `${c.fields[key]}=?`); const values = entries.map(([, value]) => value);
    assignments.push("profile_completion=?"); values.push(profileCompletion, req.user.id);
    await connection.execute(`UPDATE ${c.table} SET ${assignments.join(", ")} WHERE user_id=?`, values);
    const nameValue = data[role === "Seller" ? "sellerName" : "customerName"]; const email = data.email;
    if (nameValue || email) { const sets=[]; const params=[]; if(nameValue){sets.push("name=?");params.push(nameValue);} if(email){sets.push("email=?");params.push(email);} params.push(req.user.id); await connection.execute(`UPDATE users SET ${sets.join(", ")} WHERE id=?`, params); }
    await connection.commit();
  } catch(error) { await connection.rollback(); if(error.code === "ER_DUP_ENTRY") throw new ApiError(409, "Email, phone, or GST is already in use.", "DUPLICATE_VALUE"); throw error; } finally { connection.release(); }
  res.json({ message: "Profile updated successfully.", profile: mapProfile(await getForUser(role, req.user.id), role) });
}; }
exports.updateCustomer = updateSelf("Customer"); exports.updateSeller = updateSelf("Seller");
