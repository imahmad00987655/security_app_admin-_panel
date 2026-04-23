// models/IncidentReport.js (excerpt)
const mongoose = require("mongoose");

const MediaSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    contentType: String,
    size: Number,
    originalName: String,
    storagePath: String, // useful for deletes later
  },
  { _id: false }
);

const IncidentReportSchema = new mongoose.Schema(
  {
    officer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Officer",
      required: true,
    },
    site: { type: mongoose.Schema.Types.ObjectId, ref: "Site", required: true },
    title: String,
    notes: String,
    location: String,
    securityLevel: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "low",
    },
    actionTaken: [{ type: String }],
    media: [MediaSchema],
    occurrenceDate: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("IncidentReport", IncidentReportSchema);
