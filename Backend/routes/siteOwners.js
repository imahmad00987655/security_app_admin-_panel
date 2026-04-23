const express = require("express");
const router = express.Router();
const {
  createSiteOwner,
  getSiteOwners,
  getSiteOwnerById,
  updateSiteOwner,
  deleteSiteOwner,
  getMySites,
  getSiteDetails,
  getCompletedShifts,
  getShiftStats,
} = require("../controllers/siteOwnerController");
const { getShiftDailyReport } = require("../controllers/shiftReportController");
const verifyAdmin = require("../middlewares/authMiddleware");
const authUser = require("../middlewares/authUserMiddleware");

// Mobile Side Routes
router.get("/my-sites", authUser, getMySites);
router.get("/my-sites/:id", authUser, getSiteDetails);
router.get("/my-completed-shifts", authUser, getCompletedShifts);
router.get("/my-shift-stats", authUser, getShiftStats);

// WebSite Routes

router.post("/", verifyAdmin, createSiteOwner);
router.get("/", verifyAdmin, getSiteOwners);
router.get("/:id", verifyAdmin, getSiteOwnerById);
router.put("/:id", verifyAdmin, updateSiteOwner);
router.delete("/:id", verifyAdmin, deleteSiteOwner);

// ✅ NEW: full daily report for a shift (optionally filter by date range)
router.get("/:id/report", verifyAdmin, getShiftDailyReport);

module.exports = router;
