// models/OfficerShiftActivity.js
const mongoose = require("mongoose");

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const CheckCallSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    note: { type: String },
  },
  { _id: false }
);

const OfficerShiftActivitySchema = new mongoose.Schema(
  {
    // Core refs
    shift: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Shift",
      required: true,
      index: true,
    },
    officer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Officer",
      required: true,
      index: true,
    },
    site: { type: mongoose.Schema.Types.ObjectId, ref: "Site", required: true },

    // Occurrence date (UTC midnight, same normalization rule as Shift)
    occurrenceDate: { type: Date, required: true, index: true },

    // Optional: cache planned window for convenience (from Shift.pattern/defaults or entry)
    plannedStart: { type: String, match: HHMM },
    plannedEnd: { type: String, match: HHMM },

    // Live status for this officer on this occurrence
    status: {
      type: String,
      enum: ["not-started", "in-progress", "completed"],
      default: "not-started",
      index: true,
    },

    // Timestamps
    startedAt: { type: Date },
    completedAt: { type: Date },

    // Logs
    checkCalls: { type: [CheckCallSchema], default: [] },

    // Relations to other logs
    incidentReports: [
      { type: mongoose.Schema.Types.ObjectId, ref: "IncidentReport" },
    ],
    patrolScans: [{ type: mongoose.Schema.Types.ObjectId, ref: "ScanHistory" }],

    // Denormalized helpers
    service: { type: mongoose.Schema.Types.ObjectId, ref: "Service" },
    clientId: { type: String },
  },
  { timestamps: true }
);

// Keep (shift, officer, occurrenceDate) unique
OfficerShiftActivitySchema.index(
  { shift: 1, officer: 1, occurrenceDate: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  "OfficerShiftActivity",
  OfficerShiftActivitySchema
);
