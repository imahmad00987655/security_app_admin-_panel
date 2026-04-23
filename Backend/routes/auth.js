// routes/auth.js
const express = require("express");
const router = express.Router();

const {
  registerAdmin,
  loginAdmin,
  verifyAdminOtp,
  resendAdminOtp,
  loginUser,
  logoutUser,
  getProfile,
  adminchangePassword,
  changePassword,
  forgotPassword,
  resetPassword,
  verifyResetOtp,
  resendResetOtp,
} = require("../controllers/authController");

const authUser = require("../middlewares/authUserMiddleware"); // for regular users
const adminauth = require("../middlewares/authMiddleware"); // for admins

// -------- Admin auth --------
router.post("/admin/register", registerAdmin);
router.post("/admin/login", loginAdmin); // STEP 1 (password + status + send OTP)
router.post("/admin/verify-otp", verifyAdminOtp); // STEP 2 (verify, then issue JWT)
router.post("/admin/resend-otp", resendAdminOtp);
router.post("/admin/change-password", adminauth, adminchangePassword);

// -------- User auth --------
router.post("/user/login", loginUser);
router.post("/user/logout", authUser, logoutUser);
router.post("/user/change-password", authUser, changePassword);

// -------- Shared / profile / recovery --------
router.get("/me", authUser, getProfile);
// Forgot password: send OTP to email
router.post("/forgot-password", forgotPassword);

// Verify OTP
router.post("/verify-reset-otp", verifyResetOtp);

// Reset password (only after OTP verified)
router.post("/reset-password", resetPassword);

// Resend OTP
router.post("/resend-reset-otp", resendResetOtp);

module.exports = router;
