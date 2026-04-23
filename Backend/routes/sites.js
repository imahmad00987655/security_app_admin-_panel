const express = require("express");
const router = express.Router();
const {
  createSite,
  getSites,
  getSiteById,
  updateSite,
  deleteSite,
} = require("../controllers/siteController");
const verifyAdmin = require("../middlewares/authMiddleware");

router.post("/", verifyAdmin, createSite);
router.get("/", verifyAdmin, getSites);
router.get("/:id", verifyAdmin, getSiteById);
router.put("/:id", verifyAdmin, updateSite);
router.delete("/:id", verifyAdmin, deleteSite);

module.exports = router;
