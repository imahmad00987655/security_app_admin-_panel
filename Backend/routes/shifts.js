// routes/shifts.js
const router = require("express").Router();
const ctrl = require("../controllers/shiftController");
/// const off = require("../controllers/officerShiftController");

// --- Officer views & actions (keep these BEFORE any '/:id' routes) ---
// router.get("/officer/:officerId/upcoming", off.getUpcoming);
// router.get("/officer/:officerId/today", off.getTodayshift);
// router.get("/officer/:officerId/current", off.getCurrent);
// router.post("/:shiftId/start", off.startShift);
// router.post("/:shiftId/check-call", off.checkCall);
// router.post("/:shiftId/incident", off.reportIncident);
// router.post("/:shiftId/patrol-scan", off.patrolScan);
// router.post("/:shiftId/book-off", off.bookOff);

// --- Shift CRUD ---
router.get("/", ctrl.getAllShifts);
router.get("/:id", ctrl.getShiftById);
router.post("/", ctrl.createShift);
router.put("/:id", ctrl.updateShift);
router.delete("/:id", ctrl.deleteShift);

module.exports = router;
