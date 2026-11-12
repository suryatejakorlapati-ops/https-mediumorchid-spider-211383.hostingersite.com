const router=require('express').Router(),c=require('../controllers/user-support-ticket.controller'),asyncHandler=require('../utils/async-handler');const {authMiddleware}=require('../middleware/auth.middleware');const ApiError=require('../utils/api-error');
const userRole=(req,_res,next)=>['Customer','Seller','Manufacturer'].includes(req.user.role)?next():next(new ApiError(403,'Unauthorized.','UNAUTHORIZED'));
const protect=(method,routePath,...handlers)=>router[method](routePath,authMiddleware,userRole,...handlers);
protect('get','/',asyncHandler(c.list));protect('post','/',asyncHandler(c.create));protect('get','/:id',asyncHandler(c.detail));protect('post','/:id/messages',asyncHandler(c.message));module.exports=router;
