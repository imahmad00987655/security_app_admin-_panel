// services/authService.js
import api from "../utils/axiosInstance";

/** ---------------- Admin ---------------- **/

// Step 1: admin login -> sends OTP
export const adminLogin = (data /* { email, password } */) =>
  api.post("/auth/admin/login", data);

// Step 2: verify OTP -> returns JWT
export const adminVerifyOtp = (data /* { adminId, code } */) =>
  api.post("/auth/admin/verify-otp", data);

// Optional: resend OTP
export const adminResendOtp = (data /* { adminId } */) =>
  api.post("/auth/admin/resend-otp", data);

// Register admin (if you expose this)
export const registerAdmin = (data) => api.post("/auth/admin/register", data);

// Admin change password (requires admin token)
export const changePassword = ({ currentPassword, newPassword }) =>
  api.post("/auth/admin/change-password", { currentPassword, newPassword });
