const path = require("path");
const { pool } = require("../config/database");
const ApiError = require("../utils/api-error");

const MAX_LOGO_BYTES = 200 * 1024;
const allowedMimes = new Set(["image/png", "image/jpeg", "image/webp"]);
function positiveInt(value, fallback, maximum) { const parsed=Number.parseInt(value,10); return Number.isFinite(parsed)&&parsed>0?Math.min(parsed,maximum):fallback; }
function manufacturerId(value) { return /^\d+$/.test(String(value)) ? positiveInt(value,0,Number.MAX_SAFE_INTEGER) : 0; }
function validSignature(buffer,mime) { if(mime==="image/png")return buffer.subarray(0,4).toString("hex")==="89504e47"; if(mime==="image/jpeg")return buffer.subarray(0,3).toString("hex")==="ffd8ff"; return buffer.subarray(0,4).toString()==="RIFF"&&buffer.subarray(8,12).toString()==="WEBP"; }
function parseLogo(logoData,logoName) {
  if(typeof logoData!=="string")throw new ApiError(400,"Company logo is required.","LOGO_REQUIRED");
  const match=logoData.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if(!match||!allowedMimes.has(match[1]))throw new ApiError(400,"Logo must be a PNG, JPEG, or WebP image.","INVALID_LOGO_TYPE");
  const data=Buffer.from(match[2],"base64");
  if(!data.length||data.length>=MAX_LOGO_BYTES)throw new ApiError(400,"Company logo must be less than 200 KB.","LOGO_TOO_LARGE");
  if(!validSignature(data,match[1]))throw new ApiError(400,"The uploaded logo file is invalid.","INVALID_LOGO");
  const name=path.basename(String(logoName||"").trim());
  if(!name||name.length>255)throw new ApiError(400,"A valid logo filename is required.","INVALID_LOGO_NAME");
  return {data,mime:match[1],name};
}
function companyName(value) { const name=String(value||"").trim().replace(/\s+/g," "); if(name.length<2||name.length>160)throw new ApiError(400,"Company name must be between 2 and 160 characters.","INVALID_COMPANY_NAME"); if(!/^[\p{L}\p{N}&.,'()\- ]+$/u.test(name))throw new ApiError(400,"Company name contains unsupported characters.","INVALID_COMPANY_NAME"); return name; }

function listCompanies(logoBase) { return async (req,res) => { const page=positiveInt(req.query.page,1,100000), limit=positiveInt(req.query.limit,20,100), offset=(page-1)*limit, search=String(req.query.search||"").trim(); const where=search?"WHERE c.company_name LIKE ? OR c.company_id LIKE ?":""; const params=search?[`%${search}%`,`%${search}%`]:[]; const [counts]=await pool.execute(`SELECT COUNT(*) total FROM companies c ${where}`,params); const [rows]=await pool.execute(`SELECT c.id,c.company_id AS companyId,c.company_name AS companyName,c.logo_name AS logoName,c.manufacturer_user_id AS manufacturerUserId,u.name AS manufacturerName,p.manufacturer_id AS manufacturerId,c.created_at AS createdAt,c.updated_at AS updatedAt FROM companies c LEFT JOIN users u ON u.id=c.manufacturer_user_id LEFT JOIN manufacturer_profiles p ON p.user_id=c.manufacturer_user_id ${where} ORDER BY c.company_name ASC LIMIT ${limit} OFFSET ${offset}`,params); const totalRecords=Number(counts[0].total); res.json({data:rows.map(row=>({...row,logoUrl:`${logoBase}/${row.id}/logo`})),totalRecords,currentPage:page,totalPages:Math.max(1,Math.ceil(totalRecords/limit)),limit}); }; }
exports.list = listCompanies("/admin/companies");
exports.publicList = async (req, res) => {
  const page = positiveInt(req.query.page, 1, 100000), limit = positiveInt(req.query.limit, 20, 100), offset = (page - 1) * limit;
  const search = String(req.query.search || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 100);
  const escaped = search.replace(/[!%_]/g, character => `!${character}`), pattern = `%${escaped}%`;
  const directory = `
    SELECT c.id AS id,c.company_id AS companyId,c.company_name AS companyName,c.logo_name AS logoName,
      c.manufacturer_user_id AS manufacturerUserId,u.name AS manufacturerName,p.manufacturer_id AS manufacturerId,
      p.manufacturer_category AS manufacturerCategory,c.created_at AS createdAt,c.updated_at AS updatedAt,
      'Company' AS resultType
    FROM companies c
    LEFT JOIN users u ON u.id=c.manufacturer_user_id
    LEFT JOIN manufacturer_profiles p ON p.user_id=c.manufacturer_user_id
    WHERE c.manufacturer_user_id IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM manufacturer_profiles mp
      JOIN users mu ON mu.id=mp.user_id AND mu.role='Manufacturer' AND mu.status='Verified'
      WHERE LOWER(mp.company_name)=LOWER(c.company_name)
    )
    UNION ALL
    SELECT NULL AS id,p.manufacturer_id AS companyId,p.company_name AS companyName,NULL AS logoName,
      u.id AS manufacturerUserId,u.name AS manufacturerName,p.manufacturer_id AS manufacturerId,
      p.manufacturer_category AS manufacturerCategory,p.created_at AS createdAt,p.updated_at AS updatedAt,
      'Manufacturer' AS resultType
    FROM manufacturer_profiles p
    JOIN users u ON u.id=p.user_id AND u.role='Manufacturer' AND u.status='Verified'
    LEFT JOIN companies c ON c.manufacturer_user_id=u.id
    WHERE c.id IS NULL`;
  const where = search ? "WHERE LOWER(directory.companyName) LIKE LOWER(?) ESCAPE '!' OR LOWER(directory.companyId) LIKE LOWER(?) ESCAPE '!' OR LOWER(COALESCE(directory.manufacturerCategory,'')) LIKE LOWER(?) ESCAPE '!'" : "";
  const params = search ? [pattern, pattern, pattern] : [];
  const [[count]] = await pool.execute(`SELECT COUNT(*) AS total FROM (${directory}) directory ${where}`, params);
  const [rows] = await pool.execute(`SELECT directory.* FROM (${directory}) directory ${where}
    ORDER BY CONVERT(directory.companyName USING utf8mb4) COLLATE utf8mb4_unicode_ci ASC,
      directory.resultType ASC,COALESCE(directory.id,directory.manufacturerUserId) ASC
    LIMIT ${limit} OFFSET ${offset}`, params);
  const totalRecords = Number(count.total);
  res.json({ data: rows.map(row => ({ ...row, logoUrl: row.id ? `/companies/${row.id}/logo` : null })), totalRecords, currentPage: page, totalPages: Math.max(1, Math.ceil(totalRecords / limit)), limit });
};
exports.create = async (req,res) => { const name=companyName(req.body.companyName), logo=parseLogo(req.body.logoData,req.body.logoName), manufacturerUserId=req.body.manufacturerUserId?manufacturerId(req.body.manufacturerUserId):null; if(req.body.manufacturerUserId&&!manufacturerUserId)throw new ApiError(400,"Choose a valid manufacturer account.","INVALID_MANUFACTURER");if(manufacturerUserId){const [users]=await pool.execute("SELECT id FROM users WHERE id=? AND role='Manufacturer'",[manufacturerUserId]);if(!users[0])throw new ApiError(400,"Choose a valid manufacturer account.","INVALID_MANUFACTURER")}const connection=await pool.getConnection(); try { await connection.beginTransaction(); const placeholder=`TMP-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`; const [result]=await connection.execute("INSERT INTO companies (company_id,company_name,logo_name,logo_mime,logo_data,created_by,manufacturer_user_id) VALUES (?,?,?,?,?,?,?)",[placeholder,name,logo.name,logo.mime,logo.data,req.user.id,manufacturerUserId]); const companyId=`MBSCO-${String(result.insertId).padStart(2,"0")}`; await connection.execute("UPDATE companies SET company_id=? WHERE id=?",[companyId,result.insertId]); await connection.commit(); res.status(201).json({message:"Company added successfully.",company:{id:result.insertId,companyId,companyName:name,manufacturerUserId,logoName:logo.name,logoUrl:`/admin/companies/${result.insertId}/logo`}}); } catch(error) { await connection.rollback(); if(error.code==="ER_DUP_ENTRY")throw new ApiError(409,error.message.includes("manufacturer")?"This manufacturer is already linked to a marketplace company.":"A company with this name already exists.","DUPLICATE_COMPANY"); throw error; } finally { connection.release(); } };
exports.linkManufacturer = async(req,res)=>{const value=req.body.manufacturerUserId,manufacturerUserId=value?manufacturerId(value):null;if(value&&!manufacturerUserId)throw new ApiError(400,"Choose a valid manufacturer account.","INVALID_MANUFACTURER");if(manufacturerUserId){const [users]=await pool.execute("SELECT id FROM users WHERE id=? AND role='Manufacturer'",[manufacturerUserId]);if(!users[0])throw new ApiError(400,"Choose a valid manufacturer account.","INVALID_MANUFACTURER")}try{const [result]=await pool.execute("UPDATE companies SET manufacturer_user_id=? WHERE id=?",[manufacturerUserId,req.params.id]);if(!result.affectedRows)throw new ApiError(404,"Company not found.","COMPANY_NOT_FOUND")}catch(error){if(error.code==="ER_DUP_ENTRY")throw new ApiError(409,"This manufacturer is already linked to another marketplace company.","MANUFACTURER_ALREADY_LINKED");throw error}res.json({message:manufacturerUserId?"Manufacturer linked successfully.":"Manufacturer link removed."})};
exports.logo = async (req,res) => { const [rows]=await pool.execute("SELECT logo_name,logo_mime,logo_data,updated_at FROM companies WHERE id=? LIMIT 1",[req.params.id]); if(!rows[0])throw new ApiError(404,"Company logo not found.","COMPANY_NOT_FOUND"); res.set({"Content-Type":rows[0].logo_mime,"Content-Disposition":`inline; filename=\"${rows[0].logo_name.replace(/[\"\r\n]/g,"")}\"`,"Cache-Control":"private, max-age=3600","Cross-Origin-Resource-Policy":"cross-origin","Last-Modified":new Date(rows[0].updated_at).toUTCString()}).send(rows[0].logo_data); };
exports.remove = async (req,res) => { const [result]=await pool.execute("DELETE FROM companies WHERE id=?",[req.params.id]); if(!result.affectedRows)throw new ApiError(404,"Company not found.","COMPANY_NOT_FOUND"); res.json({message:"Company deleted successfully."}); };
