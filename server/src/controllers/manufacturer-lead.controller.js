const { pool } = require("../config/database");
const ApiError = require("../utils/api-error");

const positiveId = value => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};
const clean = (value, limit) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";

function validateLead(body) {
  const customerName = clean(body.customerName, 120);
  const customerEmail = clean(body.customerEmail, 254).toLowerCase() || null;
  const customerPhone = clean(body.customerPhone, 16);
  const productInterest = clean(body.productInterest, 180);
  const district = clean(body.district, 100);
  const state = clean(body.state, 100);
  const message = clean(body.message, 2000) || null;
  if (customerName.length < 2) throw new ApiError(400, "Enter the customer's name.", "INVALID_CUSTOMER_NAME");
  if (body.customerEmail && !customerEmail) throw new ApiError(400, "Customer email must be text.", "INVALID_CUSTOMER_EMAIL");
  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) throw new ApiError(400, "Enter a valid customer email.", "INVALID_CUSTOMER_EMAIL");
  if (!/^[+]?[-\d\s()]{8,16}$/.test(customerPhone)) throw new ApiError(400, "Enter a valid customer phone number.", "INVALID_CUSTOMER_PHONE");
  if (productInterest.length < 2) throw new ApiError(400, "Enter the product or category of interest.", "INVALID_PRODUCT_INTEREST");
  return { customerName, customerEmail, customerPhone, productInterest, district: district || null, state: state || null, message };
}

exports.create = async (req, res) => {
  const data = validateLead(req.body);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(`
      INSERT INTO manufacturer_leads
        (manufacturer_user_id, customer_name, customer_email, customer_phone,
         product_interest, district, state, customer_message)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [req.user.id, data.customerName, data.customerEmail, data.customerPhone,
      data.productInterest, data.district, data.state, data.message]);
    await connection.execute(
      "INSERT INTO manufacturer_lead_events (lead_id, actor_user_id, event_type, details) VALUES (?, ?, 'created', 'Lead received by manufacturer')",
      [result.insertId, req.user.id]
    );
    await connection.commit();
    res.status(201).json({ message: "Lead added to your distribution queue.", lead: { id: result.insertId, status: "Unassigned" } });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
};

exports.manufacturerList = async (req, res) => {
  const [rows] = await pool.execute(`
    SELECT l.id,l.customer_name customerName,l.customer_email customerEmail,
      l.customer_phone customerPhone,l.product_interest productInterest,l.district,l.state,
      l.customer_message message,l.status,l.assigned_at assignedAt,l.created_at createdAt,
      l.updated_at updatedAt,l.assigned_seller_id assignedSellerId,
      COALESCE(sp.company_name,sp.seller_name,s.name) sellerName,sp.seller_id sellerCode,
      sp.district sellerDistrict,sp.state sellerState
    FROM manufacturer_leads l
    LEFT JOIN users s ON s.id=l.assigned_seller_id
    LEFT JOIN seller_profiles sp ON sp.user_id=s.id
    WHERE l.manufacturer_user_id=?
    ORDER BY FIELD(l.status,'Unassigned','Assigned','Contacted','Qualified','Won','Lost'),l.created_at DESC
  `, [req.user.id]);
  res.json({ data: rows });
};

exports.eligibleSellers = async (req, res) => {
  const leadId = positiveId(req.params.id);
  if (!leadId) throw new ApiError(400, "Invalid lead.", "INVALID_LEAD_ID");
  const [leadRows] = await pool.execute("SELECT district,state FROM manufacturer_leads WHERE id=? AND manufacturer_user_id=?", [leadId, req.user.id]);
  if (!leadRows[0]) throw new ApiError(404, "Lead not found.", "LEAD_NOT_FOUND");
  const lead = leadRows[0];
  const [rows] = await pool.execute(`
    SELECT a.seller_id sellerUserId,sp.seller_id sellerCode,
      COALESCE(sp.company_name,sp.seller_name,s.name) sellerName,s.name accountName,
      s.email,sp.phone_number phoneNumber,sp.district,sp.state,
      CASE WHEN LOWER(TRIM(COALESCE(sp.district,'')))=LOWER(TRIM(COALESCE(?,''))) AND COALESCE(?, '')<>'' THEN 2
           WHEN LOWER(TRIM(COALESCE(sp.state,'')))=LOWER(TRIM(COALESCE(?,''))) AND COALESCE(?, '')<>'' THEN 1 ELSE 0 END locationScore,
      COUNT(DISTINCT p.id) productCount,
      COUNT(DISTINCT CASE WHEN p.id IS NOT NULL AND (LOWER(p.product_name) LIKE LOWER(?) OR LOWER(p.brand) LIKE LOWER(?) OR LOWER(c.name) LIKE LOWER(?)) THEN p.id END) interestMatchCount
    FROM seller_manufacturer_authorizations a
    JOIN users s ON s.id=a.seller_id AND s.role='Seller' AND s.status='Verified' AND s.login_allowed=TRUE
    LEFT JOIN seller_profiles sp ON sp.user_id=s.id
    LEFT JOIN products p ON p.seller_id=s.id AND p.manufacturer_authorization_id=a.id AND p.status='active'
    LEFT JOIN categories c ON c.id=p.category_id
    WHERE a.manufacturer_user_id=? AND a.request_type='Manufacturer' AND a.status='Approved'
    GROUP BY a.seller_id,sp.seller_id,sp.company_name,sp.seller_name,s.name,s.email,sp.phone_number,sp.district,sp.state
    ORDER BY locationScore DESC,interestMatchCount DESC,productCount DESC,sellerName
  `, [lead.district, lead.district, lead.state, lead.state, `%${lead.product_interest}%`, `%${lead.product_interest}%`, `%${lead.product_interest}%`, req.user.id]);
  res.json({ data: rows });
};

exports.assign = async (req, res) => {
  const leadId = positiveId(req.params.id), sellerId = positiveId(req.body.sellerId);
  if (!leadId || !sellerId) throw new ApiError(400, "Select a valid seller.", "INVALID_ASSIGNMENT");
  const note = clean(req.body.note, 500) || null;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [leads] = await connection.execute("SELECT * FROM manufacturer_leads WHERE id=? AND manufacturer_user_id=? FOR UPDATE", [leadId, req.user.id]);
    const lead = leads[0];
    if (!lead) throw new ApiError(404, "Lead not found.", "LEAD_NOT_FOUND");
    if (["Won", "Lost"].includes(lead.status)) throw new ApiError(409, "A closed lead cannot be reassigned.", "LEAD_CLOSED");
    const [sellers] = await connection.execute(`
      SELECT a.id authorization_id,s.id seller_user_id
      FROM seller_manufacturer_authorizations a JOIN users s ON s.id=a.seller_id
      WHERE a.manufacturer_user_id=? AND a.seller_id=? AND a.request_type='Manufacturer'
        AND a.status='Approved' AND s.role='Seller' AND s.status='Verified' AND s.login_allowed=TRUE
      LIMIT 1 FOR UPDATE
    `, [req.user.id, sellerId]);
    if (!sellers[0]) throw new ApiError(400, "Leads can only be assigned to an active, authorized seller for your brand.", "SELLER_NOT_AUTHORIZED");
    const previousSellerId = lead.assigned_seller_id;
    await connection.execute("UPDATE manufacturer_leads SET assigned_seller_id=?,assigned_authorization_id=?,status='Assigned',assigned_at=NOW() WHERE id=?", [sellerId, sellers[0].authorization_id, leadId]);
    const eventType = previousSellerId && Number(previousSellerId) !== sellerId ? "reassigned" : "assigned";
    await connection.execute("INSERT INTO manufacturer_lead_events (lead_id,actor_user_id,event_type,from_seller_id,to_seller_id,details) VALUES (?,?,?,?,?,?)", [leadId, req.user.id, eventType, previousSellerId, sellerId, note]);
    await connection.execute(`
      INSERT INTO notifications (user_id,type,title,message,entity_type,entity_id)
      SELECT ?, 'manufacturer_lead_assigned', ?, ?, 'manufacturer_lead', ?
      FROM users u LEFT JOIN seller_settings ss ON ss.seller_id=u.id
      WHERE u.id=? AND COALESCE(ss.notifications_enabled,TRUE)=TRUE
    `, [sellerId, eventType === "reassigned" ? "Lead assigned to you" : "New manufacturer lead", `${lead.product_interest} lead for ${lead.district || lead.state || "your area"} was assigned to you.`, leadId, sellerId]);
    if (previousSellerId && Number(previousSellerId) !== sellerId) {
      await connection.execute("INSERT INTO notifications (user_id,type,title,message,entity_type,entity_id) VALUES (?,'manufacturer_lead_reassigned','Lead reassigned','A manufacturer reassigned a lead to another authorized seller.','manufacturer_lead',?)", [previousSellerId, leadId]);
    }
    await connection.commit();
    res.json({ message: "Lead assigned successfully.", lead: { id: leadId, sellerId, status: "Assigned" } });
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
};

exports.sellerList = async (req, res) => {
  const [rows] = await pool.execute(`
    SELECT l.id,l.customer_name customerName,l.customer_email customerEmail,
      l.customer_phone customerPhone,l.product_interest productInterest,
      COALESCE(NULLIF(l.district,''),NULLIF(emailProfile.district,''),NULLIF(phoneProfile.district,'')) district,
      COALESCE(NULLIF(l.state,''),NULLIF(emailProfile.state,''),NULLIF(phoneProfile.state,'')) state,
      l.customer_message message,l.status,l.assigned_at assignedAt,l.created_at createdAt,
      mp.company_name manufacturerName,mp.manufacturer_id manufacturerCode
    FROM manufacturer_leads l
    JOIN manufacturer_profiles mp ON mp.user_id=l.manufacturer_user_id
    JOIN seller_manufacturer_authorizations a ON a.id=l.assigned_authorization_id AND a.status='Approved' AND a.seller_id=l.assigned_seller_id
    LEFT JOIN customer_profiles emailProfile ON l.customer_email IS NOT NULL AND LOWER(emailProfile.email)=LOWER(l.customer_email)
    LEFT JOIN customer_profiles phoneProfile ON l.customer_phone IS NOT NULL AND phoneProfile.phone_number=l.customer_phone
    WHERE l.assigned_seller_id=? ORDER BY l.updated_at DESC,l.id DESC
  `, [req.user.id]);
  res.json({ data: rows });
};

exports.updateSellerStatus = async (req, res) => {
  const leadId = positiveId(req.params.id);
  const status = req.body.status;
  const allowed = ["Contacted", "Qualified", "Won", "Lost"];
  if (!leadId || !allowed.includes(status)) throw new ApiError(400, "Choose a valid lead status.", "INVALID_LEAD_STATUS");
  const note = clean(req.body.note, 500) || null;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute("SELECT l.id,l.manufacturer_user_id,l.status FROM manufacturer_leads l JOIN seller_manufacturer_authorizations a ON a.id=l.assigned_authorization_id AND a.status='Approved' AND a.seller_id=l.assigned_seller_id WHERE l.id=? AND l.assigned_seller_id=? FOR UPDATE", [leadId, req.user.id]);
    const lead = rows[0];
    if (!lead) throw new ApiError(404, "Assigned lead not found.", "LEAD_NOT_FOUND");
    if (["Won", "Lost"].includes(lead.status)) throw new ApiError(409, "This lead is closed.", "LEAD_CLOSED");
    await connection.execute("UPDATE manufacturer_leads SET status=? WHERE id=?", [status, leadId]);
    await connection.execute("INSERT INTO manufacturer_lead_events (lead_id,actor_user_id,event_type,from_status,to_status,details) VALUES (?,?,?,?,?,?)", [leadId, req.user.id, "status_changed", lead.status, status, note]);
    await connection.execute("INSERT INTO notifications (user_id,type,title,message,entity_type,entity_id) VALUES (?,'manufacturer_lead_status','Seller updated lead',?,'manufacturer_lead',?)", [lead.manufacturer_user_id, `Your seller updated a lead to ${status.toLowerCase()}.${note ? ` ${note}` : ""}`, leadId]);
    await connection.commit();
    res.json({ message: "Lead status updated.", lead: { id: leadId, status } });
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
};

exports.sellerUpdateAssignment = async (req, res) => {
  const leadId = positiveId(req.params.id);
  const decision = req.body.decision;
  if (!leadId || !["Accepted", "Declined"].includes(decision)) throw new ApiError(400, "Choose accept or decline.", "INVALID_ASSIGNMENT_DECISION");
  const note = clean(req.body.note, 500) || null;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(`
      SELECT l.id,l.manufacturer_user_id,l.status,a.status authorization_status
      FROM manufacturer_leads l JOIN seller_manufacturer_authorizations a ON a.id=l.assigned_authorization_id AND a.status='Approved' AND a.seller_id=l.assigned_seller_id
      WHERE l.id=? AND l.assigned_seller_id=? FOR UPDATE
    `, [leadId, req.user.id]);
    const lead = rows[0];
    if (!lead) throw new ApiError(404, "Assigned lead not found.", "LEAD_NOT_FOUND");
    if (lead.status !== "Assigned") throw new ApiError(409, "This assignment has already been processed.", "ASSIGNMENT_PROCESSED");
    if (decision === "Accepted") {
      await connection.execute("UPDATE manufacturer_leads SET status='Contacted' WHERE id=?", [leadId]);
      await connection.execute("INSERT INTO manufacturer_lead_events (lead_id,actor_user_id,event_type,from_status,to_status,details) VALUES (?,?,'status_changed','Assigned','Contacted',?)", [leadId, req.user.id, note || "Seller accepted the lead"]);
    } else {
      await connection.execute("UPDATE manufacturer_leads SET assigned_seller_id=NULL,assigned_authorization_id=NULL,assigned_at=NULL,status='Unassigned' WHERE id=?", [leadId]);
      await connection.execute("INSERT INTO manufacturer_lead_events (lead_id,actor_user_id,event_type,from_seller_id,details) VALUES (?,?,'reassigned',?,?)", [leadId, req.user.id, req.user.id, note || "Seller declined; returned to manufacturer queue"]);
    }
    await connection.execute("INSERT INTO notifications (user_id,type,title,message,entity_type,entity_id) VALUES (?,'manufacturer_lead_seller_response',?,?, 'manufacturer_lead',?)", [lead.manufacturer_user_id, decision === "Accepted" ? "Seller accepted a lead" : "Seller declined a lead", decision === "Accepted" ? "An authorized seller accepted an assigned lead." : `An authorized seller declined the lead.${note ? ` ${note}` : ""}`, leadId]);
    await connection.commit();
    res.json({ message: decision === "Accepted" ? "Lead accepted." : "Lead returned to manufacturer queue.", status: decision === "Accepted" ? "Contacted" : "Unassigned" });
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
};

exports.events = async (req, res) => {
  const leadId = positiveId(req.params.id);
  const [access] = await pool.execute(`SELECT l.id FROM manufacturer_leads l
    LEFT JOIN seller_manufacturer_authorizations a ON a.id=l.assigned_authorization_id
    WHERE l.id=? AND (l.manufacturer_user_id=? OR (l.assigned_seller_id=? AND a.status='Approved' AND a.seller_id=?))`, [leadId, req.user.id, req.user.id, req.user.id]);
  if (!access[0]) throw new ApiError(404, "Lead not found.", "LEAD_NOT_FOUND");
  const [rows] = await pool.execute(`
    SELECT e.id,e.event_type eventType,e.from_status fromStatus,e.to_status toStatus,
      e.details,e.created_at createdAt,u.name actorName,
      COALESCE(fp.company_name,fp.seller_name) fromSeller,
      COALESCE(tp.company_name,tp.seller_name) toSeller,
      CASE WHEN e.from_seller_id=? THEN TRUE ELSE FALSE END actorWasSeller
    FROM manufacturer_lead_events e
    JOIN manufacturer_leads l ON l.id=e.lead_id
    JOIN users u ON u.id=e.actor_user_id
    LEFT JOIN seller_profiles fp ON fp.user_id=e.from_seller_id
    LEFT JOIN seller_profiles tp ON tp.user_id=e.to_seller_id
    WHERE e.lead_id=? ORDER BY e.created_at DESC,e.id DESC
  `, [req.user.id, leadId]);
  res.json({ data: rows.map(({ actorWasSeller, ...row }) => ({ ...row, fromSeller: actorWasSeller ? "You" : row.fromSeller, toSeller: req.user.role === "Seller" && row.toSeller ? "You" : row.toSeller })) });
};
