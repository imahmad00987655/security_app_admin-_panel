// models/Shift.js
const mongoose = require("mongoose");
const { Schema } = mongoose;

/** Utility: validate "HH:mm" (24-hour) */
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/* ---------- Sub-schemas ---------- */

const OfficerSummarySchema = new Schema(
  {
    officer: { type: Schema.Types.ObjectId, ref: "Officer", required: true },
    duration: { type: Number, default: 0 }, // hours
    cost: { type: Number, default: 0 },
  },
  { _id: false }
);

const OccurrenceEntrySchema = new Schema(
  {
    officer: { type: Schema.Types.ObjectId, ref: "Officer", required: true },
    start: { type: String, required: true, match: HHMM },
    end: { type: String, required: true, match: HHMM },
    durationMin: { type: Number, required: true },
    durationHours: { type: Number, required: true },
    dayCostOfficer: { type: Number, required: true },
  },
  { _id: false }
);

/** One calendar date with its entries */
const OccurrenceSchema = new Schema(
  {
    date: { type: Date, required: true }, // date-only UTC midnight
    entries: { type: [OccurrenceEntrySchema], default: [] },

    // Per-day status
    status: {
      type: String,
      enum: ["not-started", "in-progress", "completed"],
      default: "not-started",
    },

    // NEW: per-occurrence toggles (nullable to allow inheritance)
    enableCheckCall: { type: Boolean, default: undefined },
    enablePatrolScan: { type: Boolean, default: undefined },
    ownerCanViewShiftLog: { type: Boolean, default: undefined },
  },
  { _id: false }
);

/** Recurrence pattern used to generate the occurrences */
const PatternSchema = new Schema(
  {
    frequency: {
      type: String,
      enum: ["daily", "weekly", "monthly"],
      required: true,
    },
    startDate: { type: Date, required: true }, // date-only
    endDate: { type: Date, required: true }, // date-only

    // WEEKLY
    weeklyByDays: [{ type: Number, min: 0, max: 6 }], // 0..6 (Sun..Sat)

    // MONTHLY
    monthlyMode: { type: String, enum: ["byDate", "byOrdinal"] },
    byDates: [{ type: Number, min: 1, max: 31 }],
    byOrdinal: {
      ordinal: { type: String, enum: ["1", "2", "3", "4", "last"] },
      weekday: { type: Number, min: 0, max: 6 },
    },

    // EXCLUSIONS
    exclusions: [{ type: Date }], // date-only

    // Assignment behaviour
    assignmentMode: {
      type: String,
      enum: ["fixed", "roundRobin", "balanced"],
      default: "fixed",
      required: true,
    },

    // Default working window for generated entries
    defaultStart: { type: String, required: true, match: HHMM },
    defaultEnd: { type: String, required: true, match: HHMM },
    applyDefaultsToAll: { type: Boolean, default: true },
  },
  { _id: false }
);

/* ---------- Root schema ---------- */

const ShiftSchema = new Schema(
  {
    clientId: { type: String },

    // refs
    site: { type: Schema.Types.ObjectId, ref: "Site", required: true },
    service: { type: Schema.Types.ObjectId, ref: "Service", required: true },

    // base date shown on the card (often same as pattern.startDate)
    date: { type: Date, required: true }, // date-only

    // computed/denormalized for quick list display
    officers: { type: [OfficerSummarySchema], default: [] },

    // generation pattern + concrete schedule
    pattern: { type: PatternSchema, required: true },
    occurrences: { type: [OccurrenceSchema], default: [] },

    // overall totals
    totalCost: { type: Number, default: 0 },
    serviceCost: { type: Number, default: 0 },
    serviceDescription: { type: String },

    // root shift status
    status: {
      type: String,
      enum: ["scheduled", "in-progress", "completed"],
      default: "scheduled",
      index: true,
    },

    // TOP-LEVEL DEFAULT TOGGLES (apply unless an occurrence overrides)
    enableCheckCall: { type: Boolean, default: true },
    enablePatrolScan: { type: Boolean, default: true },
    ownerCanViewShiftLog: { type: Boolean, default: true },
  },
  { timestamps: true }
);

/** Indexes for common queries */
ShiftSchema.index({ site: 1, date: 1 });
ShiftSchema.index({ service: 1 });
ShiftSchema.index({ "occurrences.date": 1 });

/** Helpers: normalize "YYYY-MM-DD" to Date(UTC 00:00) */
function asDateOnly(d) {
  if (!d) return d;
  if (d instanceof Date) {
    return new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    );
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d));
  if (m) {
    const y = Number(m[1]),
      mo = Number(m[2]) - 1,
      da = Number(m[3]);
    return new Date(Date.UTC(y, mo, da));
  }
  return new Date(d);
}

/** Pre-validate: coerce date-only fields + inherit toggles into occurrences when unset */
ShiftSchema.pre("validate", function (next) {
  this.date = asDateOnly(this.date);

  if (this.pattern) {
    this.pattern.startDate = asDateOnly(this.pattern.startDate);
    this.pattern.endDate = asDateOnly(this.pattern.endDate);
    if (Array.isArray(this.pattern.exclusions)) {
      this.pattern.exclusions = this.pattern.exclusions.map(asDateOnly);
    }
  }

  if (Array.isArray(this.occurrences)) {
    this.occurrences = this.occurrences.map((o) => {
      return { ...o, date: asDateOnly(o.date) };
    });
  }

  next();
});

/** Clean JSON: expose `id`, hide `__v` */
ShiftSchema.set("toJSON", {
  virtuals: true,
  versionKey: false,
  transform: (_, ret) => {
    ret.id = ret._id;
    delete ret._id;
    return ret;
  },
});

module.exports = mongoose.model("Shift", ShiftSchema);
