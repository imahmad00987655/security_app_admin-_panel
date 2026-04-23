const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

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

const siteOwnerSchema = new mongoose.Schema(
  {
    customerName: {
      type: String,
      required: true,
    },
    contactName: {
      type: String,
      required: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
    },
    password: {
      type: String,
      required: true,
    },
    phoneNumber: {
      type: String,
      required: true,
    },
    address: {
      type: String,
      required: true,
    },
    postcode: {
      type: String,
      required: true,
    },

    role: {
      type: String,
      default: "siteOwner",
    },
    status: {
      type: String,
      enum: ["active", "blocked"],
      default: "active",
    },
    otpHash: { type: String },
    otpExpiresAt: { type: Date },
    otpAttempts: { type: Number, default: 0 },
    isOtpVerified: { type: Boolean, default: false },
    isAccessReport: {
      type: Boolean,
      default: false, // true/false toggle; default set to false
    },
    fcmTokens: { type: [FcmTokenSchema], default: [] },
  },
  { timestamps: true }
);

// Hash password before saving
siteOwnerSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

module.exports = mongoose.model("SiteOwner", siteOwnerSchema);
