const express = require("express");
const router = express.Router();
const {
  createService,
  getServices,
  getServiceById,
  updateService,
  deleteService,
} = require("../controllers/serviceController");
const verifyAdmin = require("../middlewares/authMiddleware");

router.post("/", verifyAdmin, createService);
router.get("/", verifyAdmin, getServices);
router.put("/:id", verifyAdmin, updateService);
router.delete("/:id", verifyAdmin, deleteService);

module.exports = router;
