// models/ScanHistory.js
const mongoose = require("mongoose");

const scanHistorySchema = new mongoose.Schema(
  {
    officer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Officer",
      required: true,
    },
    site: { type: mongoose.Schema.Types.ObjectId, ref: "Site", required: true },

    // Optional metadata from mobile after QR and radius checks
    lat: Number,
    lng: Number,
    scannedAt: { type: Date, default: Date.now },

    // Tie to a specific shift occurrence for reporting (optional)
    shift: { type: mongoose.Schema.Types.ObjectId, ref: "Shift" },
    occurrenceDate: { type: Date },

    // Client-provided radius & checkpoint info (we store as-is)
    isWithinRadius: { type: Boolean }, // true/false from client
    deltaMeters: { type: Number }, // distance calculated on client
    checkpointId: { type: String }, // _id of site.qrPoints[x] (stringified)
    checkpointLabel: { type: String }, // e.g., "Gate A"
  },
  { timestamps: true }
);

scanHistorySchema.index({ officer: 1, site: 1, scannedAt: -1 });

module.exports = mongoose.model("ScanHistory", scanHistorySchema);
