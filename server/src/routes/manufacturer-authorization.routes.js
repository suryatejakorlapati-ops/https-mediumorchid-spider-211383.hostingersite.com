const router = require("express").Router();
const { param } = require("express-validator");
const controller = require("../controllers/manufacturer-authorization.controller");
const asyncHandler = require("../utils/async-handler");
const validate = require("../middleware/validate.middleware");
const { authMiddleware, requireRole } = require("../middleware/auth.middleware");

const protect=(method,routePath,role,...handlers)=>router[method](routePath,authMiddleware,requireRole(role),...handlers);
protect("get","/seller/manufacturers","Seller",asyncHandler(controller.manufacturers));
protect("get","/seller/requests","Seller",asyncHandler(controller.sellerRequests));
protect("post","/seller/requests","Seller",asyncHandler(controller.createRequest));
protect("get","/seller/brands","Seller",asyncHandler(controller.approvedBrands));
protect("get","/manufacturer/requests","Manufacturer",asyncHandler(controller.manufacturerRequests));
protect("get","/manufacturer/sellers","Manufacturer",asyncHandler(controller.manufacturerSellers));
protect("patch","/manufacturer/requests/:id","Manufacturer",param("id").isInt({ min: 1 }),validate,asyncHandler(controller.decideManufacturer));
protect("get","/admin/external-requests","Admin",asyncHandler(controller.externalRequests));
protect("patch","/admin/external-requests/:id","Admin",param("id").isInt({ min: 1 }),validate,asyncHandler(controller.decideExternal));
protect("get","/admin/external-requests/:id/license","Admin",param("id").isInt({ min: 1 }),validate,asyncHandler(controller.licenseFile));

module.exports = router;
