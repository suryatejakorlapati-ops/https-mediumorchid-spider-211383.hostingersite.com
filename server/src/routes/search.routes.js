const router = require("express").Router();
const controller = require("../controllers/search.controller");
const asyncHandler = require("../utils/async-handler");

router.get("/suggestions", asyncHandler(controller.suggestions));

module.exports = router;
