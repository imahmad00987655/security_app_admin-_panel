const express = require("express");
const router = express.Router();
const {
  createOfficer,
  getOfficers,
  getOfficerById,
  updateOfficer,
  deleteOfficer,
} = require("../controllers/officerController");

const {
  getMyShifts,
  getShiftDetails,
  startShift,
  endShift,
  getSiteOwnerContact,
  recordScan,
  getMyScanHistory,
  reportIncident,
} = require("../controllers/officerShiftController");

const verifyAdmin = require("../middlewares/authMiddleware");
const authUser = require("../middlewares/authUserMiddleware");
const upload = require("../middlewares/upload");

router.post("/", verifyAdmin, createOfficer);
router.get("/", verifyAdmin, getOfficers);
router.get("/:id", verifyAdmin, getOfficerById);
router.put("/:id", verifyAdmin, updateOfficer);
router.delete("/:id", verifyAdmin, deleteOfficer);

module.exports = router;
