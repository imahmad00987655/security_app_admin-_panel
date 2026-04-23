// routes/subUserRoutes.js
const express = require("express");
const router = express.Router();

const {
  getSubUsers,
  getSubUserById,
  createSubUser,
  updateSubUser,
  deleteSubUser,
  toggleBlockSubUser,
} = require("../controllers/subUserController");

const verifyAdmin = require("../middlewares/authMiddleware");

// Protect all sub-user routes
router.get("/", verifyAdmin, getSubUsers);
router.get("/:id", verifyAdmin, getSubUserById);
router.post("/", verifyAdmin, createSubUser);
router.patch("/:id", verifyAdmin, updateSubUser);
router.delete("/:id", verifyAdmin, deleteSubUser);
router.patch("/:id/toggle-block", verifyAdmin, toggleBlockSubUser);
module.exports = router;
