const router=require("express").Router(),controller=require("../controllers/customer-settings.controller"),asyncHandler=require("../utils/async-handler");
const {authMiddleware,customerMiddleware}=require("../middleware/auth.middleware");
const protect=(method,routePath,...handlers)=>router[method](routePath,authMiddleware,customerMiddleware,...handlers);protect("get","/",asyncHandler(controller.get));protect("put","/",asyncHandler(controller.update));module.exports=router;
