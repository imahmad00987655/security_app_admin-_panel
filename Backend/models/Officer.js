const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const ServiceRateSchema = new mongoose.Schema(
  {
    serviceKey: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    currency: { type: String, default: "GBP", trim: true },
    rate: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const FcmTokenSchema = new mongoose.Schema(
  {
    token: { type: String, required: true, trim: true },
    platform: {
      type: String,
      enum: ["android", "ios", "web", "unknown"],
      default: "unknown",
    },
    deviceId: { type: String, trim: true },
    lastSeenAt: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const officerSchema = new mongoose.Schema(
  {
    staffName: { type: String, required: true, trim: true },
    phoneNumber: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    password: { type: String, required: true }, // required on create; optional on update (controller handles)
    address: { type: String, required: true },
    siaLicenseNumber: { type: String, required: true, trim: true },
    licenseExpiryDate: { type: Date, required: true },
    visaExpiryDate: { type: Date, required: true },
    visaType: {
      type: String,
      required: true,
      enum: [
        "UK Citizen",
        "Work Visa",
        "Student Visa",
        "Permanent Resident",
        "EU Citizen",
        "Spouse Visa",
        "Other",
      ],
    },
    role: { type: String, default: "officer" },
    employeeCode: {
      type: String,
      required: true, // or false if optional
      unique: true, // if you want no duplicates
      trim: true,
    },
    status: { type: String, enum: ["active", "blocked"], default: "active" },

    // OTP / auth helpers
    otpHash: { type: String },
    otpExpiresAt: { type: Date },
    otpAttempts: { type: Number, default: 0 },
    isOtpVerified: { type: Boolean, default: false },

    // ✅ New: per-officer service rates
    serviceRates: { type: [ServiceRateSchema], default: [] },
    fcmTokens: { type: [FcmTokenSchema], default: [] },
  },
  { timestamps: true }
);

// Hash password when changed
officerSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

module.exports = mongoose.model("Officer", officerSchema);
