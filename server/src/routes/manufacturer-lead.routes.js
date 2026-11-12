const router = require("express").Router();
const controller = require("../controllers/manufacturer-lead.controller");
const asyncHandler = require("../utils/async-handler");
const { authMiddleware, requireRole } = require("../middleware/auth.middleware");

router.post("/manufacturer/leads", authMiddleware, requireRole("Manufacturer"), asyncHandler(controller.create));
router.get("/manufacturer/leads", authMiddleware, requireRole("Manufacturer"), asyncHandler(controller.manufacturerList));
router.get("/manufacturer/leads/:id/sellers", authMiddleware, requireRole("Manufacturer"), asyncHandler(controller.eligibleSellers));
router.post("/manufacturer/leads/:id/assign", authMiddleware, requireRole("Manufacturer"), asyncHandler(controller.assign));
router.get("/manufacturer/leads/:id/events", authMiddleware, requireRole("Manufacturer"), asyncHandler(controller.events));
router.get("/seller/manufacturer-leads", authMiddleware, requireRole("Seller"), asyncHandler(controller.sellerList));
router.patch("/seller/manufacturer-leads/:id/status", authMiddleware, requireRole("Seller"), asyncHandler(controller.updateSellerStatus));
router.patch("/seller/manufacturer-leads/:id/assignment", authMiddleware, requireRole("Seller"), asyncHandler(controller.sellerUpdateAssignment));
router.get("/seller/manufacturer-leads/:id/events", authMiddleware, requireRole("Seller"), asyncHandler(controller.events));

module.exports = router;
