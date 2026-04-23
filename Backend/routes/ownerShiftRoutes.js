// routes/ownerShiftRoutes.js
const express = require("express");
const router = express.Router();

const {
  getSiteShiftsForOwner,
} = require("../controllers/ownerShiftController");
const { getOwnerShiftReport } = require("../controllers/ownerReportController");

const authUser = require("../middlewares/authUserMiddleware");

/**
 * GET site owner view for a single site:
 * - today: date == today (UTC)
 * - upcoming: future dates (status != completed)
 * - completed: status == completed, with logs (check-calls, patrol scans, incident reports)
 *   gated by per-occurrence toggles (falling back to shift-level).
 *
 * Query: ?view=today|upcoming|completed|all&date=YYYY-MM-DD
 */
router.get("/owner/sites/:siteId/shifts", authUser, getSiteShiftsForOwner);

/**
 * GET consolidated report across all sites owned by the requester:
 * - includes site name + status
 * - for each shift: all occurrences with date, timing, status, hours, entries
 * - completed occurrences include logs when allowed by toggles.
 */
router.get("/owner/reports/shifts", authUser, getOwnerShiftReport);

module.exports = router;
