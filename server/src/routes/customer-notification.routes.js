const router = require("express").Router();
const controller = require("../controllers/notification.controller");
const asyncHandler = require("../utils/async-handler");
const { authMiddleware, customerMiddleware } = require("../middleware/auth.middleware");

const protect = (method, routePath, ...handlers) => router[method](routePath, authMiddleware, customerMiddleware, ...handlers);
protect("get", "/", asyncHandler(controller.sellerList));
protect("patch", "/read-all", asyncHandler(controller.markAllRead));
protect("patch", "/:id/read", asyncHandler(controller.markRead));
protect("delete", "/selected", asyncHandler(controller.removeSelected));
protect("delete", "/", asyncHandler(controller.removeAll));

module.exports = router;
