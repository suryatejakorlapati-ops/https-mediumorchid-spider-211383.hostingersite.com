const path = require("path");
const { pool } = require("../config/database");
const ApiError = require("../utils/api-error");

const id = value => { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const text = (value, max) => String(value || "").trim().replace(/\s+/g, " ").slice(0, max);
const notify = (db, userId, type, title, message, authorizationId) => db.execute(
  "INSERT INTO notifications (user_id,type,title,message,entity_type,entity_id) VALUES (?,?,?,?, 'seller_manufacturer_authorization',?)",
  [userId, type, title, message, authorizationId]
);
const cleanFile = value => {
  if (!value) return null;
  if (typeof value.data !== "string" || value.data.length > 5_800_000) throw new ApiError(400, "License file must be 4 MB or smaller.", "LICENSE_FILE_TOO_LARGE");
  const match = value.data.match(/^data:(application\/pdf|image\/png|image\/jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new ApiError(400, "License file must be a PDF, PNG, or JPEG.", "INVALID_LICENSE_FILE");
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > 4 * 1024 * 1024) throw new ApiError(400, "License file must be 4 MB or smaller.", "LICENSE_FILE_TOO_LARGE");
  const valid = match[1] === "application/pdf" ? buffer.subarray(0, 5).toString() === "%PDF-"
    : match[1] === "image/png" ? buffer.subarray(0, 4).toString("hex") === "89504e47"
      : buffer.subarray(0, 3).toString("hex") === "ffd8ff";
  if (!valid) throw new ApiError(400, "The license file is invalid.", "INVALID_LICENSE_FILE");
  const name = path.basename(String(value.name || "license").replace(/[\\/]/g, "_")).slice(0, 255);
  return { name, mime: match[1], data: buffer };
};

exports.manufacturers = async (_req, res) => {
  const [rows] = await pool.execute("SELECT u.id userId,p.manufacturer_id manufacturerId,p.company_name companyName,p.manufacturer_category manufacturerCategory,p.state,p.district FROM manufacturer_profiles p JOIN users u ON u.id=p.user_id WHERE u.role='Manufacturer' AND u.status='Verified' AND u.login_allowed=TRUE ORDER BY p.company_name");
  res.json({ data: rows });
};

exports.sellerRequests = async (req, res) => {
  const [rows] = await pool.execute(`SELECT a.id,a.request_type requestType,a.manufacturer_user_id manufacturerUserId,a.external_manufacturer_name manufacturerName,a.license_number licenseNumber,a.license_file_name licenseFileName,a.status,a.decision_note decisionNote,a.decided_at decidedAt,a.created_at createdAt,p.company_name onboardedManufacturerName,p.manufacturer_id manufacturerId
    FROM seller_manufacturer_authorizations a LEFT JOIN manufacturer_profiles p ON p.user_id=a.manufacturer_user_id WHERE a.seller_id=? ORDER BY a.updated_at DESC,a.id DESC`, [req.user.id]);
  res.json({ data: rows });
};

exports.createRequest = async (req, res) => {
  const requestType = req.body.requestType === "External" ? "External" : "Manufacturer";
  const manufacturerUserId = requestType === "Manufacturer" ? id(req.body.manufacturerUserId) : null;
  const externalName = requestType === "External" ? text(req.body.manufacturerName, 160) : null;
  const licenseNumber = requestType === "External" ? text(req.body.licenseNumber, 120) : null;
  const licenseFile = requestType === "External" ? cleanFile(req.body.licenseFile) : null;
  if (requestType === "Manufacturer" && !manufacturerUserId) throw new ApiError(400, "Select an onboarded manufacturer.", "MANUFACTURER_REQUIRED");
  if (requestType === "External" && (externalName.length < 2 || !licenseNumber)) throw new ApiError(400, "Enter the manufacturer name and license number.", "LICENSE_DETAILS_REQUIRED");
  if (requestType === "Manufacturer") {
    const [manufacturers] = await pool.execute("SELECT id FROM users WHERE id=? AND role='Manufacturer' AND status='Verified' AND login_allowed=TRUE", [manufacturerUserId]);
    if (!manufacturers[0]) throw new ApiError(400, "Select an active onboarded manufacturer.", "INVALID_MANUFACTURER");
  }
  const authorizationKey = requestType === "Manufacturer" ? `manufacturer:${manufacturerUserId}` : `external:${externalName.toLocaleLowerCase("en").normalize("NFKC")}`;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.execute("SELECT id,status FROM seller_manufacturer_authorizations WHERE seller_id=? AND authorization_key=? FOR UPDATE", [req.user.id, authorizationKey]);
    if (existing[0] && existing[0].status !== "Rejected") throw new ApiError(409, "A request for this manufacturer is already pending or approved.", "DUPLICATE_AUTHORIZATION_REQUEST");
    let authorizationId;
    if (existing[0]) {
      authorizationId = existing[0].id;
      await connection.execute("UPDATE seller_manufacturer_authorizations SET request_type=?,manufacturer_user_id=?,external_manufacturer_name=?,license_number=?,license_file_name=?,license_file_mime=?,license_file_data=?,status='Pending',decision_note=NULL,decided_by=NULL,decided_at=NULL WHERE id=?", [requestType, manufacturerUserId, externalName, licenseNumber, licenseFile?.name || null, licenseFile?.mime || null, licenseFile?.data || null, authorizationId]);
    } else {
      const [created] = await connection.execute("INSERT INTO seller_manufacturer_authorizations (seller_id,authorization_key,request_type,manufacturer_user_id,external_manufacturer_name,license_number,license_file_name,license_file_mime,license_file_data) VALUES (?,?,?,?,?,?,?,?,?)", [req.user.id, authorizationKey, requestType, manufacturerUserId, externalName, licenseNumber, licenseFile?.name || null, licenseFile?.mime || null, licenseFile?.data || null]);
      authorizationId = created.insertId;
    }
    const message = requestType === "External" ? `License review requested for ${externalName}.` : "A seller requested brand authorization.";
    if (manufacturerUserId) await notify(connection, manufacturerUserId, "manufacturer_authorization_request", "New seller request", message, authorizationId);
    else await connection.execute("INSERT INTO notifications (user_id,type,title,message,entity_type,entity_id) SELECT id,'external_license_review','Seller license needs review',?, 'seller_manufacturer_authorization',? FROM users WHERE role='Admin' AND status<>'Inactive'", [message, authorizationId]);
    await notify(connection, req.user.id, "manufacturer_authorization_submitted", "Authorization request submitted", `Your ${requestType === "External" ? "license review" : "manufacturer approval"} request is pending.`, authorizationId);
    await connection.commit();
    res.status(201).json({ message: "Authorization request submitted.", id: authorizationId, status: "Pending" });
  } catch (error) { await connection.rollback(); if (error.code === "ER_DUP_ENTRY") throw new ApiError(409, "A request for this brand already exists.", "DUPLICATE_AUTHORIZATION_REQUEST"); throw error; }
  finally { connection.release(); }
};

exports.approvedBrands = async (req, res) => {
  const [rows] = await pool.execute(`SELECT a.id authorizationId,a.request_type requestType,a.manufacturer_user_id manufacturerUserId,a.external_manufacturer_name manufacturerName,
      COALESCE(co.company_name,p.company_name,a.external_manufacturer_name) brandName,COALESCE(co.id,ec.id) companyId
    FROM seller_manufacturer_authorizations a LEFT JOIN manufacturer_profiles p ON p.user_id=a.manufacturer_user_id
    LEFT JOIN companies co ON co.manufacturer_user_id=a.manufacturer_user_id
    LEFT JOIN companies ec ON a.request_type='External' AND LOWER(ec.company_name)=LOWER(a.external_manufacturer_name)
    WHERE a.seller_id=? AND a.status='Approved' ORDER BY brandName`, [req.user.id]);
  res.json({ data: rows });
};

exports.manufacturerRequests = async (req, res) => {
  const [rows] = await pool.execute(`SELECT a.id,a.license_number licenseNumber,a.license_file_name licenseFileName,a.status,a.decision_note decisionNote,a.created_at createdAt,
      s.id sellerUserId,s.name sellerName,s.email,s.status sellerStatus,p.seller_id sellerId,p.company_name sellerCompany,p.phone_number phoneNumber,p.state,p.district,p.address
    FROM seller_manufacturer_authorizations a JOIN users s ON s.id=a.seller_id LEFT JOIN seller_profiles p ON p.user_id=s.id
    WHERE a.manufacturer_user_id=? AND a.request_type='Manufacturer' ORDER BY FIELD(a.status,'Pending','Approved','Rejected'),a.created_at DESC`, [req.user.id]);
  res.json({ data: rows });
};

exports.manufacturerSellers = async (req, res) => {
  const [rows] = await pool.execute(`SELECT a.id authorizationId,a.approved_at approvedAt,a.updated_at updatedAt,p.seller_id sellerId,p.seller_name sellerName,s.name accountName,s.email,p.company_name sellerCompany,p.phone_number phoneNumber,p.state,p.district,p.address,
      COUNT(DISTINCT pr.id) productCount
    FROM seller_manufacturer_authorizations a JOIN users s ON s.id=a.seller_id LEFT JOIN seller_profiles p ON p.user_id=s.id
    LEFT JOIN products pr ON pr.manufacturer_authorization_id=a.id AND pr.status<>'deleted'
    WHERE a.manufacturer_user_id=? AND a.request_type='Manufacturer' AND a.status='Approved' AND s.status='Verified'
    GROUP BY a.id,p.seller_id,p.seller_name,s.name,s.email,p.company_name,p.phone_number,p.state,p.district,p.address,a.approved_at,a.updated_at ORDER BY p.company_name,p.seller_name`, [req.user.id]);
  res.json({ data: rows });
};

async function decide(req, res, type) {
  const requestId = id(req.params.id), status = req.body.status, decisionNote = text(req.body.decisionNote, 500) || null;
  if (!requestId || !["Approved", "Rejected"].includes(status)) throw new ApiError(400, "Choose Approve or Reject.", "INVALID_AUTHORIZATION_DECISION");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(`SELECT * FROM seller_manufacturer_authorizations WHERE id=? AND request_type=?${type === "Manufacturer" ? " AND manufacturer_user_id=?" : " AND request_type='External'"} FOR UPDATE`, type === "Manufacturer" ? [requestId, "Manufacturer", req.user.id] : [requestId, "External"]);
    const request = rows[0];
    if (!request) throw new ApiError(404, "Authorization request not found.", "AUTHORIZATION_NOT_FOUND");
    if (request.status === "Rejected" || (request.status === "Approved" && status === "Approved")) throw new ApiError(409, "This request has already been decided.", "AUTHORIZATION_ALREADY_DECIDED");
    if (type === "Admin" && request.status === "Rejected") throw new ApiError(409, "This external license request has already been rejected.", "AUTHORIZATION_ALREADY_DECIDED");
    await connection.execute("UPDATE seller_manufacturer_authorizations SET status=?,decision_note=?,decided_by=?,decided_at=NOW(),approved_at=IF(?='Approved',NOW(),NULL) WHERE id=?", [status, decisionNote, req.user.id, status, requestId]);
    if (status === "Rejected" && request.status === "Approved") await connection.execute("UPDATE products SET status='inactive' WHERE manufacturer_authorization_id=? AND status IN ('active','pending')", [requestId]);
    const headline = status === "Approved" ? "Brand authorization approved" : request.status === "Approved" ? "Brand authorization revoked" : "Brand authorization declined";
    await notify(connection, request.seller_id, "manufacturer_authorization_result", headline, `Your ${request.request_type === "External" ? request.external_manufacturer_name : "manufacturer"} request was ${status.toLowerCase()}.${decisionNote ? ` ${decisionNote}` : ""}`, requestId);
    await connection.commit();
    res.json({ message: headline, status });
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
exports.decideManufacturer = (req, res) => decide(req, res, "Manufacturer");
exports.decideExternal = (req, res) => decide(req, res, "Admin");

exports.externalRequests = async (_req, res) => {
  const [rows] = await pool.execute(`SELECT a.id,a.external_manufacturer_name manufacturerName,a.license_number licenseNumber,a.license_file_name licenseFileName,a.status,a.decision_note decisionNote,a.created_at createdAt,
      s.id sellerUserId,s.name sellerName,s.email,p.seller_id sellerId,p.company_name sellerCompany,p.phone_number phoneNumber,p.state,p.district,p.address
    FROM seller_manufacturer_authorizations a JOIN users s ON s.id=a.seller_id LEFT JOIN seller_profiles p ON p.user_id=s.id
    WHERE a.request_type='External' ORDER BY FIELD(a.status,'Pending','Approved','Rejected'),a.created_at DESC`);
  res.json({ data: rows });
};

exports.licenseFile = async (req, res) => {
  const [rows] = await pool.execute("SELECT license_file_name,license_file_mime,license_file_data FROM seller_manufacturer_authorizations WHERE id=? AND request_type='External'", [id(req.params.id)]);
  if (!rows[0]?.license_file_data) throw new ApiError(404, "License document not found.", "LICENSE_DOCUMENT_NOT_FOUND");
  res.set({ "Content-Type": rows[0].license_file_mime, "Content-Disposition": `inline; filename=\"${rows[0].license_file_name.replace(/[\"\r\n]/g, "")}\"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }).send(rows[0].license_file_data);
};
