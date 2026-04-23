const Admin = require("../models/Admin");
const bcrypt = require("bcryptjs");
const logActivity = require("../utils/logActivity");
const jwt = require("jsonwebtoken");
const Officer = require("../models/Officer");
const SiteOwner = require("../models/SiteOwner");
const nodemailer = require("nodemailer");
const sendEmail = require("../utils/sendMail");
const { generateOtp, hashOtp, verifyOtp } = require("../utils/otp");
const { addFcmTokenToUser } = require("../utils/push");
const { removeFcmTokenFromUser } = require("../utils/push");

const JWT_SECRET = process.env.JWT_SECRET;

// Register
exports.registerAdmin = async (req, res) => {
  try {
    const { fullName, email, password } = req.body;

    // Check for existing admin
    const existing = await Admin.findOne({ email });
    if (existing) {
      return res.status(400).json({ message: "Admin already exists" });
    }

    // Create admin
    const admin = await Admin.create({ fullName, email, password });

    await logActivity({
      type: "success",
      message: "New admin registered",
      details: `${fullName} (${email})`,
    });

    res.status(201).json({
      message: "Admin registered successfully",
      admin: { id: admin._id, email: admin.email },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// Change Password
exports.adminchangePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const adminId = req.admin.id; // set by auth middleware

    // 1. Find admin
    const admin = await Admin.findById(adminId);
    if (!admin) {
      return res.status(404).json({ message: "Admin not found" });
    }

    // 2. Check current password
    const isMatch = await bcrypt.compare(currentPassword, admin.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Current password is incorrect" });
    }

    // 3. Set new password (do NOT hash here — Mongoose will handle it)
    admin.password = newPassword;

    // 4. Save
    await admin.save();

    await logActivity({
      type: "success",
      message: "Password changed",
      details: `${admin.fullName} (${admin.email}) changed password`,
    });

    res.status(200).json({ message: "Password updated successfully" });
  } catch (err) {
    console.error("Change password error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// STEP 1: Login -> send OTP
exports.loginAdmin = async (req, res) => {
  try {
    const { email, password } = req.body;

    const admin = await Admin.findOne({ email });
    if (!admin) {
      return res.status(404).json({ message: "Invalid credentials" });
    }

    // Check account status
    if (admin.status !== "active") {
      return res
        .status(403)
        .json({ message: "Account is blocked. Contact support." });
    }

    // Password check
    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // Generate & store OTP (10 min expiry)
    const code = generateOtp();
    admin.otpHash = await hashOtp(code);
    admin.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    admin.otpAttempts = 0;
    await admin.save();

    // Email the OTP
    const html = `
      <div style="font-family:Arial,sans-serif">
        <h2>Falcon FM — Your Login OTP</h2>
        <p>Hello ${admin.fullName},</p>
        <p>Your one-time passcode is:</p>
        <p style="font-size:28px;font-weight:bold;letter-spacing:3px">${code}</p>
        <p>This code will expire in 10 minutes. If you did not attempt to sign in, please ignore this email.</p>
      </div>
    `;
    await sendEmail(admin.email, "Your Falcon FM Login OTP", html);

    await logActivity?.({
      type: "info",
      message: "Admin login (OTP sent)",
      details: `${admin.fullName} (${admin.email}) requested OTP`,
    });

    // Return a short-lived reference for the verify step (use admin id)
    res.status(200).json({
      message: "OTP sent to your email",
      otpRequired: true,
      adminId: String(admin._id), // to identify which account to verify
    });
  } catch (err) {
    console.error("LOGIN ERROR:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

exports.verifyAdminOtp = async (req, res) => {
  try {
    const { adminId, code } = req.body;

    const admin = await Admin.findById(adminId);
    if (!admin) return res.status(404).json({ message: "Account not found" });

    // status check again (in case changed between steps)
    if (admin.status !== "active") {
      return res
        .status(403)
        .json({ message: "Account is blocked. Contact support." });
    }

    // basic attempt limiting
    if (admin.otpAttempts >= 5) {
      return res
        .status(429)
        .json({ message: "Too many OTP attempts. Request a new OTP." });
    }

    // expiry check
    if (!admin.otpExpiresAt || admin.otpExpiresAt < new Date()) {
      return res
        .status(400)
        .json({ message: "OTP expired. Please request a new one." });
    }

    // verify
    const ok = await verifyOtp(code, admin.otpHash || "");
    if (!ok) {
      admin.otpAttempts += 1;
      await admin.save();
      return res
        .status(400)
        .json({ message: "Invalid OTP. Please try again." });
    }

    // clear OTP fields
    admin.otpHash = undefined;
    admin.otpExpiresAt = undefined;
    admin.otpAttempts = 0;
    await admin.save();

    // Issue JWT
    const token = jwt.sign(
      { id: admin._id, email: admin.email },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    await logActivity?.({
      type: "info",
      message: "Admin login (OTP verified)",
      details: `${admin.fullName} (${admin.email}) logged in`,
    });

    res.status(200).json({
      message: "Login successful",
      token,
      admin: { id: admin._id, email: admin.email, fullName: admin.fullName },
    });
  } catch (err) {
    console.error("VERIFY OTP ERROR:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

exports.resendAdminOtp = async (req, res) => {
  try {
    const { adminId } = req.body;
    const admin = await Admin.findById(adminId);
    if (!admin) return res.status(404).json({ message: "Account not found" });

    if (admin.status !== "active") {
      return res
        .status(403)
        .json({ message: "Account is blocked. Contact support." });
    }

    const code = generateOtp();
    admin.otpHash = await hashOtp(code);
    admin.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    admin.otpAttempts = 0;
    await admin.save();

    const html = `
      <div style="font-family:Arial,sans-serif">
        <h2>Falcon FM — New Login OTP</h2>
        <p>Hello ${admin.fullName},</p>
        <p>Your new one-time passcode is:</p>
        <p style="font-size:28px;font-weight:bold;letter-spacing:3px">${code}</p>
        <p>This code will expire in 10 minutes.</p>
      </div>
    `;
    await sendEmail(admin.email, "Your Falcon FM Login OTP (Resent)", html);

    res.status(200).json({ message: "OTP resent to your email" });
  } catch (err) {
    console.error("RESEND OTP ERROR:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// Shared login controller
exports.loginUser = async (req, res) => {
  const { email, password, fcmToken, platform, deviceId } = req.body; // 👈 accept token & device info

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  let user = await SiteOwner.findOne({ email });
  let userType = "siteowner";
  if (!user) {
    user = await Officer.findOne({ email });
    userType = "officer";
  }

  if (!user) return res.status(401).json({ message: "Invalid credentials" });
  if (user.status === "blocked") {
    return res
      .status(401)
      .json({ message: "Your account is blocked. Please contact support." });
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) return res.status(401).json({ message: "Invalid credentials" });

  const token = jwt.sign({ id: user._id, role: user.role }, JWT_SECRET, {
    expiresIn: "7d",
  });

  // 🔐 Save FCM token (best-effort; never block login)
  try {
    if (fcmToken) {
      const Model = userType === "officer" ? Officer : SiteOwner;
      await addFcmTokenToUser(Model, user._id, {
        token: fcmToken,
        platform: platform || "unknown",
        deviceId: deviceId || undefined,
      });
    }
  } catch (e) {
    console.warn("FCM token save failed:", e?.message || e);
  }

  res.status(200).json({
    message: "Login successful",
    token,
    user: {
      ...user.toObject(),
      role: userType,
    },
  });
};

// Remove FCM when logout
exports.logoutUser = async (req, res) => {
  try {
    const { id, role } = req.user || {};
    if (!id || !role) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    let { fcmToken } = req.body || {};
    fcmToken = (fcmToken || "").trim();

    if (fcmToken) {
      const Model = role === "officer" ? Officer : SiteOwner;
      await Model.updateOne(
        { _id: id },
        { $pull: { fcmTokens: { token: fcmToken } } }
      );
    }

    return res.json({ message: "Logged out" });
  } catch (e) {
    return res.status(500).json({ message: "Failed to logout" });
  }
};

// Get profile
exports.getProfile = async (req, res) => {
  const { id, role } = req.user;

  const Model = role === "officer" ? Officer : SiteOwner;
  const user = await Model.findById(id).select("-password");

  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  res.status(200).json({ user });
};

// Change password
exports.changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const { id, role } = req.user;

  const Model = role === "officer" ? Officer : SiteOwner;
  const user = await Model.findById(id);

  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  const isMatch = await bcrypt.compare(currentPassword, user.password);
  if (!isMatch) {
    return res.status(400).json({ message: "Current password is incorrect" });
  }

  user.password = newPassword;
  await user.save();

  res.status(200).json({ message: "Password changed successfully" });
};

// Forgot Password
// Step 1: Request Password Reset (send OTP)
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: "Email is required" });

    // Find user in both collections
    let user = await Officer.findOne({ email });
    let role = "officer";
    if (!user) {
      user = await SiteOwner.findOne({ email });
      role = "siteOwner";
    }
    if (!user) return res.status(404).json({ message: "User not found" });

    if (user.status !== "active") {
      return res
        .status(403)
        .json({ message: "Account blocked. Contact support." });
    }

    // Generate OTP
    const code = generateOtp();
    user.otpHash = await hashOtp(code);
    user.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 min
    user.otpAttempts = 0;
    await user.save();

    // Send email
    const html = `
      <div style="font-family:Arial,sans-serif">
        <h2>Password Reset Request</h2>
        <p>Hello ${user.staffName || user.contactName},</p>
        <p>Your one-time passcode for password reset is:</p>
        <p style="font-size:28px;font-weight:bold;letter-spacing:3px">${code}</p>
        <p>This code will expire in 10 minutes.</p>
      </div>
    `;
    await sendEmail(user.email, "Your Password Reset OTP", html);

    res.status(200).json({
      message: "OTP sent to your email",
      userId: user._id,
      role,
    });
  } catch (err) {
    console.error("FORGOT PASSWORD ERROR:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// Step 2: Verify OTP
exports.verifyResetOtp = async (req, res) => {
  try {
    const { userId, role, code } = req.body;
    if (!userId || !role || !code)
      return res.status(400).json({ message: "All fields are required" });

    const Model = role === "officer" ? Officer : SiteOwner;
    const user = await Model.findById(userId);
    if (!user) return res.status(404).json({ message: "User not found" });

    if (!user.otpExpiresAt || user.otpExpiresAt < new Date()) {
      return res.status(400).json({ message: "OTP expired. Request new one." });
    }

    if (user.otpAttempts >= 5) {
      return res
        .status(429)
        .json({ message: "Too many OTP attempts. Request new OTP." });
    }

    const ok = await verifyOtp(code, user.otpHash || "");
    if (!ok) {
      user.otpAttempts += 1;
      await user.save();
      return res.status(400).json({ message: "Invalid OTP. Try again." });
    }

    // OTP is valid → clear otp fields but mark verified
    user.otpHash = undefined;
    user.otpExpiresAt = undefined;
    user.otpAttempts = 0;
    user.isOtpVerified = true;
    await user.save();

    res
      .status(200)
      .json({ message: "OTP verified. You can now reset password." });
  } catch (err) {
    console.error("VERIFY RESET OTP ERROR:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// Step 3: Reset Password
exports.resetPassword = async (req, res) => {
  try {
    let { userId, role, newPassword } = req.body;
    if (!userId || !role || !newPassword) {
      return res.status(400).json({ message: "All fields are required" });
    }

    // normalize role to match your models
    const normalizedRole = String(role).trim().toLowerCase();
    const Model = normalizedRole === "officer" ? Officer : SiteOwner;

    const user = await Model.findById(userId);
    if (!user) return res.status(404).json({ message: "User not found" });

    if (!user.isOtpVerified) {
      return res
        .status(400)
        .json({ message: "OTP verification required before reset" });
    }

    // ❗ DO NOT HASH HERE — let the schema pre('save') do it
    user.password = newPassword;

    // clear OTP state so it can't be reused
    user.isOtpVerified = false;
    user.otpHash = undefined;
    user.otpExpiresAt = undefined;
    user.otpAttempts = 0;

    await user.save(); // pre('save') will hash password

    return res.status(200).json({ message: "Password reset successful" });
  } catch (err) {
    console.error("RESET PASSWORD ERROR:", err);
    return res.status(500).json({ message: "Something went wrong" });
  }
};

// Step 4: Resend OTP
exports.resendResetOtp = async (req, res) => {
  try {
    const { userId, role } = req.body;
    if (!userId || !role)
      return res.status(400).json({ message: "UserId and role required" });

    const Model = role === "officer" ? Officer : SiteOwner;
    const user = await Model.findById(userId);
    if (!user) return res.status(404).json({ message: "User not found" });

    if (user.status !== "active") {
      return res
        .status(403)
        .json({ message: "Account blocked. Contact support." });
    }

    const code = generateOtp();
    user.otpHash = await hashOtp(code);
    user.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    user.otpAttempts = 0;
    await user.save();

    const html = `
      <div style="font-family:Arial,sans-serif">
        <h2>New Password Reset OTP</h2>
        <p>Hello ${user.staffName || user.contactName},</p>
        <p>Your new passcode is:</p>
        <p style="font-size:28px;font-weight:bold;letter-spacing:3px">${code}</p>
        <p>This code will expire in 10 minutes.</p>
      </div>
    `;
    await sendEmail(user.email, "Your New Password Reset OTP", html);

    res.status(200).json({ message: "OTP resent to your email" });
  } catch (err) {
    console.error("RESEND RESET OTP ERROR:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};
