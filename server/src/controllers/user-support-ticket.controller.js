const { pool } = require('../config/database');
const ApiError = require('../utils/api-error');
const { nextOnlineSupport } = require('../services/support-assignment.service');

const categories = new Set(['Login / Account','Profile','Product','Catalogue','Quotation','Enquiry','Chat','Seller Issue','Customer Issue','Technical Issue','Notification','Other']);
const priorities = new Set(['Low','Medium','High','Critical']);
const id = value => { const number=Number.parseInt(value,10); return Number.isSafeInteger(number)&&number>0?number:null; };
const clean = (value,max=2000) => String(value||'').trim().slice(0,max);
const access = (req,alias='t') => req.user.role==='Customer'
  ? {sql:`${alias}.customer_id=?`,params:[req.user.id]}
  : req.user.role==='Manufacturer'
    ? {sql:`${alias}.manufacturer_id=?`,params:[req.user.id]}
    : {sql:`${alias}.seller_id=?`,params:[req.user.id]};

exports.list = async (req,res) => {
  const a=access(req);
  const [rows]=await pool.execute(`SELECT t.id,t.ticket_number ticketNumber,t.subject,t.category,t.priority,t.status,t.created_at createdAt,t.updated_at updatedAt,p.product_name productName,q.quotation_number quotationNumber FROM support_tickets t LEFT JOIN products p ON p.id=t.related_product_id LEFT JOIN quotation_requests q ON q.id=t.related_quotation_id WHERE ${a.sql} ORDER BY t.created_at DESC`,a.params);
  res.json({data:rows});
};
exports.create = async (req,res) => {
  const subject=clean(req.body.subject,180),description=clean(req.body.description),category=req.body.category,priority=req.body.priority||'Medium',quotationId=id(req.body.relatedQuotationId),productId=id(req.body.relatedProductId);
  if(subject.length<3||description.length<5||!categories.has(category)||!priorities.has(priority))throw new ApiError(400,'Enter valid ticket details.','INVALID_TICKET');
  if(req.user.role==='Manufacturer'&&(quotationId||productId))throw new ApiError(400,'Manufacturer tickets cannot reference a seller product or quotation yet.','INVALID_RELATED_ITEM');
  let customerId=req.user.role==='Customer'?req.user.id:null,sellerId=req.user.role==='Seller'?req.user.id:null,manufacturerId=req.user.role==='Manufacturer'?req.user.id:null;
  if(quotationId){const [rows]=await pool.execute('SELECT customer_id,seller_id,product_id FROM quotation_requests WHERE id=? AND (customer_id=? OR seller_id=?)',[quotationId,req.user.id,req.user.id]);if(!rows[0])throw new ApiError(403,'Quotation cannot be linked.','QUOTATION_FORBIDDEN');customerId=rows[0].customer_id;sellerId=rows[0].seller_id;}
  const db=await pool.getConnection();
  try{await db.beginTransaction();const supportId=await nextOnlineSupport(db),status=supportId?'Assigned':'New',assignedAt=supportId?new Date():null;
    const [result]=await db.execute("INSERT INTO support_tickets (ticket_number,created_by_type,created_by_id,customer_id,seller_id,manufacturer_id,support_id,subject,description,category,priority,status,related_product_id,related_quotation_id,assigned_at) VALUES ('PENDING',?,?,?,?,?,?,?,?,?,?,?,?,?,?)",[req.user.role,req.user.id,customerId,sellerId,manufacturerId,supportId,subject,description,category,priority,status,productId,quotationId,assignedAt]);
    const ticketNumber=`MB-TKT-${100000+result.insertId}`;await db.execute('UPDATE support_tickets SET ticket_number=? WHERE id=?',[ticketNumber,result.insertId]);
    if(supportId)await db.execute("INSERT INTO notifications (user_id,type,title,message,entity_type,entity_id) VALUES (?,'support_ticket_assigned','New support ticket assigned',?,'support_ticket',?)",[supportId,`${ticketNumber}: ${subject}`,result.insertId]);
    await db.execute("INSERT INTO notifications (user_id,type,title,message,entity_type,entity_id) VALUES (?,'support_ticket_created','Support ticket created',?,'support_ticket',?)",[req.user.id,`${ticketNumber} has been created.`,result.insertId]);
    await db.commit();res.status(201).json({ticket:{id:result.insertId,ticketNumber,status,supportId}});
  }catch(error){await db.rollback();throw error;}finally{db.release();}
};
exports.detail = async (req,res) => {
  const ticketId=id(req.params.id),a=access(req);
  const [rows]=await pool.execute(`SELECT t.id,t.ticket_number ticketNumber,t.subject,t.description,t.category,t.priority,t.status,t.created_at createdAt,p.product_name productName,q.quotation_number quotationNumber FROM support_tickets t LEFT JOIN products p ON p.id=t.related_product_id LEFT JOIN quotation_requests q ON q.id=t.related_quotation_id WHERE t.id=? AND ${a.sql}`,[ticketId,...a.params]);
  if(!rows[0])throw new ApiError(404,'Ticket not found.','TICKET_NOT_FOUND');
  const [messages]=await pool.execute("SELECT m.id,m.sender_type senderType,u.name senderName,m.message,m.created_at createdAt FROM support_ticket_messages m JOIN users u ON u.id=m.sender_id WHERE m.ticket_id=? AND (m.audience='All' OR m.audience=?) ORDER BY m.created_at",[ticketId,req.user.role]);
  res.json({ticket:rows[0],messages});
};
exports.message = async (req,res) => {
  const ticketId=id(req.params.id),message=clean(req.body.message),a=access(req);
  if(!message)throw new ApiError(400,'Message is required.','MESSAGE_REQUIRED');
  const db=await pool.getConnection();
  try{await db.beginTransaction();const [rows]=await db.execute(`SELECT id,ticket_number,support_id,status FROM support_tickets t WHERE t.id=? AND ${a.sql} FOR UPDATE`,[ticketId,...a.params]);
    if(!rows[0])throw new ApiError(404,'Ticket not found.','TICKET_NOT_FOUND');if(['Resolved','Closed'].includes(rows[0].status))throw new ApiError(409,'This ticket is resolved and its conversation is read-only.','TICKET_READ_ONLY');
    await db.execute('INSERT INTO support_ticket_messages (ticket_id,sender_type,sender_id,audience,message) VALUES (?,?,?,?,?)',[ticketId,req.user.role,req.user.id,req.user.role,message]);
    if(rows[0].support_id)await db.execute("INSERT INTO notifications (user_id,type,title,message,entity_type,entity_id) VALUES (?,'support_ticket_reply',?,?, 'support_ticket',?)",[rows[0].support_id,`${req.user.role} replied`,`${rows[0].ticket_number} has a new reply.`,ticketId]);
    await db.commit();res.status(201).json({message:'Reply sent.'});
  }catch(error){await db.rollback();throw error;}finally{db.release();}
};
