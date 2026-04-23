// models/Site.js
const mongoose = require("mongoose");

// --- Subschemas ---
const ServiceRateSchema = new mongoose.Schema(
  {
    serviceKey: { type: String, required: true, trim: true }, // e.g., "guarding"
    label: { type: String, required: true, trim: true }, // human readable
    currency: { type: String, default: "GBP", trim: true },
    rate: { type: Number, default: 0, min: 0 }, // default 0 if missing
  },
  { _id: false }
);

const QrPointSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    // Optional: can store a data URL / CDN URL if you pre-render QR
    qrImage: { type: String, trim: true },
  },
  { timestamps: true }
);

// --- Main Site schema ---
const SiteSchema = new mongoose.Schema(
  {
    siteOwner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SiteOwner",
      required: true,
    },

    siteName: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    postalCode: { type: String, required: true, trim: true },

    siteType: {
      type: String,
      enum: ["Commercial", "Residential", "Industrial", "Other"],
      required: true,
    },

    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },

    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },

    // Per-site service rates
    serviceRates: { type: [ServiceRateSchema], default: [] },

    // Multiple QR points with their own lat/lng/title
    qrPoints: { type: [QrPointSchema], default: [] },

    // (legacy) single QR code image (kept for backwards-compatibility)
    qrCode: { type: String, trim: true },
  },
  { timestamps: true }
);

// Helpful index for owner lookups
SiteSchema.index({ siteOwner: 1, createdAt: -1 });

module.exports = mongoose.model("Site", SiteSchema);
