const express = require("express");
const router = express.Router();
const { getDashboardData } = require("../controllers/adminController");
const verifyAdmin = require("../middlewares/authMiddleware");

router.get("/dashboard", verifyAdmin, getDashboardData);

module.exports = router;
