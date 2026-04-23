const express = require("express");
const router = express.Router();
const {
  listShifts,
  getShiftOccurrenceDetail,
  startShift,
  completeShift,
  addCheckCall,
  createIncident,
  createPatrolScan,
  listUpcomingShifts,
  listCompletedShifts,
  listMissedShifts,
  getCompletedShiftHistory,
} = require("../controllers/officerShiftController");
const upload = require("../middlewares/upload");
const authUser = require("../middlewares/authUserMiddleware");

router.get("/shifts", authUser, listShifts);
router.get(
  "/shifts/:shiftId/occurrences/:date",
  authUser,
  getShiftOccurrenceDetail
);

router.post("/shifts/:shiftId/occurrences/:date/start", authUser, startShift);
router.post(
  "/shifts/:shiftId/occurrences/:date/complete",
  authUser,
  completeShift
);
router.post(
  "/shifts/:shiftId/occurrences/:date/check-call",
  authUser,
  addCheckCall
);

// ✅ Protect incidents route
router.post(
  "/officer/incidents",
  authUser, // <-- must set req.user
  upload.array("media", 10), // field: "media", up to 10 files
  createIncident
);

router.post("/patrol-scan", authUser, createPatrolScan);

// NEW lists
router.get("/shifts/upcoming", authUser, listUpcomingShifts);
router.get("/shifts/completed", authUser, listCompletedShifts);
router.get("/shifts/missed", authUser, listMissedShifts);

// NEW detail for completed shift history
router.get(
  "/shifts/:shiftId/occurrences/:date/history",
  authUser,
  getCompletedShiftHistory
);

module.exports = router;
