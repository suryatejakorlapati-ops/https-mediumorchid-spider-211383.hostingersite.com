const router=require("express").Router();
const controller=require("../controllers/seller-settings.controller");
const asyncHandler=require("../utils/async-handler");
const {authMiddleware,sellerMiddleware}=require("../middleware/auth.middleware");
const protect=(method,routePath,...handlers)=>router[method](routePath,authMiddleware,sellerMiddleware,...handlers);
protect("get","/",asyncHandler(controller.get));
protect("put","/",asyncHandler(controller.update));
module.exports=router;
