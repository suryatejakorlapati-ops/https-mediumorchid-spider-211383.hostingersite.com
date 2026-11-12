const router = require("express").Router();
const controller = require("../controllers/wishlist.controller");
const asyncHandler = require("../utils/async-handler");
const { authMiddleware, customerMiddleware } = require("../middleware/auth.middleware");

const protect = (method, routePath, ...handlers) => router[method](routePath, authMiddleware, customerMiddleware, ...handlers);
protect("get", "/", asyncHandler(controller.list));
protect("get", "/ids", asyncHandler(controller.ids));
protect("post", "/toggle", asyncHandler(controller.toggle));
protect("delete", "/:productId", asyncHandler(controller.remove));

module.exports = router;
