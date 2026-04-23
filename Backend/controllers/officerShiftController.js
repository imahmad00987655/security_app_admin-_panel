// controllers/officerMobileController.js
const Officer = require("../models/Officer.js");
const Shift = require("../models/Shift");
const ScanHistory = require("../models/ScanHistory");
const IncidentReport = require("../models/IncidentReport");
const Site = require("../models/Site");
const OfficerShiftActivity = require("../models/OfficerShiftActivity.js");
const { DateTime } = require("luxon");
const { v4: uuidv4 } = require("uuid");
const { uploadBuffer } = require("../utils/firebase");
const SiteOwner = require("../models/SiteOwner");

// Helper loader (works with both CJS and ESM exports)
async function getPushHelper() {
  // If your helper is CJS you can also:
  // return require("../utils/sendPushNotification");
  const mod = await import("../utils/sendPushNotification.js");
  const lib = mod.default ?? mod; // support CJS default export interop
  return {
    sendPushNotification: lib.sendPushNotification,
    sendPushNotificationToMany: lib.sendPushNotificationToMany,
  };
}

async function sendOwnerPushForShift(shift, title, body, data = {}) {
  // Assumes Site has a ref field named `siteOwner` (ObjectId -> SiteOwner)
  const site = await Site.findById(shift.site).select("siteOwner").lean();
  const ownerId = site?.siteOwner;
  if (!ownerId) return { success: 0, failed: 0, total: 0 };
  const owner = await SiteOwner.findById(ownerId).select("fcmTokens").lean();
  const tokens = (owner?.fcmTokens || []).map((t) => t.token).filter(Boolean);
  if (!tokens.length) return { success: 0, failed: 0, total: 0 };
  const { sendPushNotificationToMany } = await getPushHelper();
  return sendPushNotificationToMany(
    tokens,
    title || "",
    body || "",
    data || {}
  );
}

/* ----------------------------- Utilities ----------------------------- */

/** Coerce any "date-only" to UTC midnight */
function asDateOnly(d) {
  if (!d) return d;
  if (d instanceof Date) {
    return new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    );
  }
  const s = String(d).trim();
  let m =
    /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) ||
    /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const dt = new Date(s);
  if (!isNaN(dt)) {
    return new Date(
      Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate())
    );
  }
  return new Date(d);
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

const HHMM_STRICT = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Accepts "H:mm", "HH:mm", "H", "HH" and normalizes to "HH:mm" */
function normalizeHHMM(s) {
  if (s == null) return null;
  s = String(s).trim();
  const m = /^(\d{1,2})(?::?(\d{2}))?$/.exec(s);
  if (!m) return null;
  let h = Math.min(23, Math.max(0, parseInt(m[1], 10)));
  let min = Math.min(59, Math.max(0, parseInt(m[2] ?? "0", 10)));
  return `${pad2(h)}:${pad2(min)}`;
}

function toMinutes(hhmm) {
  const [h, m] = (hhmm || "0:0").split(":").map(Number);
  return h * 60 + m;
}

/** Includes overnight windows (e.g., 22:00..06:00) */
function isNowWithinWindow(startRaw, endRaw, nowHHMM) {
  const start = normalizeHHMM(startRaw);
  const end = normalizeHHMM(endRaw);
  if (!start || !end || !HHMM_STRICT.test(start) || !HHMM_STRICT.test(end))
    return false;

  const n = toMinutes(nowHHMM);
  const s = toMinutes(start);
  const e = toMinutes(end);

  if (s <= e) return s <= n && n <= e; // same-day
  return n >= s || n <= e; // overnight
}

function isOvernight(startRaw, endRaw) {
  const s = normalizeHHMM(startRaw),
    e = normalizeHHMM(endRaw);
  if (!s || !e) return false;
  return toMinutes(s) > toMinutes(e);
}

function addDaysUTC(d, days) {
  const x = new Date(d.getTime());
  x.setUTCDate(x.getUTCDate() + days);
  return x;
}

/** Get Y/M/D + HH:mm for 'now' in a given IANA timezone, and "today" as a UTC date-only for that TZ */
function tzPartsNow(tz = "UTC") {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());

  const get = (t) => parts.find((p) => p.type === t)?.value;
  const y = Number(get("year"));
  const m = Number(get("month"));
  const d = Number(get("day"));
  const hh = get("hour") || "00";
  const mm = get("minute") || "00";

  return {
    y,
    m,
    d,
    hhmm: `${hh}:${mm}`,
    todayUtc: new Date(Date.UTC(y, m - 1, d)), // date-only UTC midnight for that TZ
  };
}

function toYMD(d) {
  const x = asDateOnly(d);
  return isNaN(x) ? null : x.toISOString().slice(0, 10);
}

function minStartHHMM(entries) {
  let min = +Infinity,
    out = null;
  for (const e of entries || []) {
    const start = normalizeHHMM(e.start);
    if (!start) continue;
    const mins = toMinutes(start);
    if (mins < min) {
      min = mins;
      out = start;
    }
  }
  return out;
}

function maxEndHHMM(entries) {
  let maxMin = -1,
    out = null;
  for (const e of entries || []) {
    const end = normalizeHHMM(e.end);
    if (!end || !HHMM_STRICT.test(end)) continue;
    const mins = toMinutes(end);
    if (mins > maxMin) {
      maxMin = mins;
      out = end;
    }
  }
  return out;
}

function sumBy(arr, pick) {
  return (arr || []).reduce((acc, x) => acc + (Number(pick(x)) || 0), 0);
}

/** Find entries for an officer on a given occurrence date */
function getOfficerEntriesForDate(shift, officerId, dateOnly) {
  const occ = (shift.occurrences || []).find(
    (o) => asDateOnly(o.date).getTime() === asDateOnly(dateOnly).getTime()
  );
  if (!occ) return { occurrence: null, entries: [] };
  const entries = (occ.entries || []).filter(
    (e) => String(e.officer) === String(officerId)
  );
  return { occurrence: occ, entries };
}

/** Strict/loose helpers (to tolerate legacy data missing entry.officer) */
function entriesForOfficerStrict(occurrence, officerId) {
  return (occurrence.entries || []).filter(
    (e) => String(e.officer) === String(officerId)
  );
}
function entriesForOfficerLoose(shift, occurrence, officerId) {
  const strict = entriesForOfficerStrict(occurrence, officerId);
  if (strict.length) return strict;

  const entries = occurrence.entries || [];
  const singleEntryNoOfficer = entries.length === 1 && !entries[0].officer;
  const summaries = shift.officers || [];
  const singleAssignedOfficer =
    summaries.length === 1 &&
    String(summaries[0].officer) === String(officerId);

  if (singleEntryNoOfficer && singleAssignedOfficer) return entries;

  const anyMissingOfficer = entries.some((e) => !e.officer);
  const allSummariesThisOfficer =
    summaries.length > 0 &&
    summaries.every((s) => String(s.officer) === String(officerId));

  if (anyMissingOfficer && allSummariesThisOfficer) {
    return entries.filter(
      (e) => !e.officer || String(e.officer) === String(officerId)
    );
  }
  return [];
}

/** Build planned windows for response (prefer mine → occurrence entries → pattern defaults) */
function plannedWindowsFor(shift, occurrence, mine) {
  const pick = mine && mine.length ? mine : occurrence.entries || [];
  const windows = pick
    .map(({ start, end }) => ({
      start: normalizeHHMM(start) || start,
      end: normalizeHHMM(end) || end,
    }))
    .filter((w) => !!w.start && !!w.end);

  if (
    windows.length === 0 &&
    shift.pattern?.defaultStart &&
    shift.pattern?.defaultEnd
  ) {
    const s = normalizeHHMM(shift.pattern.defaultStart);
    const e = normalizeHHMM(shift.pattern.defaultEnd);
    if (s && e) windows.push({ start: s, end: e });
  }
  return windows;
}

function fmtYMD(d) {
  return asDateOnly(d).toISOString().slice(0, 10);
}
function dlog(on, ...args) {
  if (on) console.log(...args);
}

/** Create or get Activity doc for an officer/shift/date */
async function ensureActivity({ shift, officerId, occurrenceDate }) {
  const occDateOnly = asDateOnly(occurrenceDate);
  let act = await OfficerShiftActivity.findOne({
    shift: shift._id,
    officer: officerId,
    occurrenceDate: occDateOnly,
  });

  if (!act) {
    const { entries } = getOfficerEntriesForDate(shift, officerId, occDateOnly);
    const first = entries?.[0];
    act = await OfficerShiftActivity.create({
      shift: shift._id,
      officer: officerId,
      site: shift.site,
      service: shift.service,
      clientId: shift.clientId,
      occurrenceDate: occDateOnly,
      plannedStart: first?.start,
      plannedEnd: first?.end,
      status: "not-started",
    });
  }
  return act;
}

async function getActivityDoc(shiftId, officerId, occurrenceDate) {
  const doc = await OfficerShiftActivity.findOne({
    shift: shiftId,
    officer: officerId,
    occurrenceDate: asDateOnly(occurrenceDate),
  })
    .populate("incidentReports")
    .populate("patrolScans");

  return doc || null;
}

/* ----------------------------- API Handlers ----------------------------- */

/** GET /api/officer/shifts?when=today|current|upcoming&tz=...&debug=0|1 */
exports.listShifts = async (req, res, next) => {
  try {
    const officerId = req.user.id;
    const when = (req.query.when || "today").toLowerCase();
    const tz = req.query.tz || "UTC";
    const debug = req.query.debug === "1";

    const { y, m, d, hhmm, todayUtc } = tzPartsNow(tz);
    const yesterdayUtc = addDaysUTC(todayUtc, -1);

    let dateFilter = {};
    if (when === "upcoming") {
      dateFilter = { "occurrences.date": { $gt: todayUtc } };
    } else if (when === "today") {
      dateFilter = { "occurrences.date": todayUtc };
    } else if (when === "current") {
      dateFilter = { "occurrences.date": { $in: [yesterdayUtc, todayUtc] } };
    }

    const shifts = await Shift.find({
      "occurrences.entries.officer": officerId,
      ...dateFilter,
    })
      .populate("site", "siteName address city postalCode latitude longitude")
      .populate("service", "serviceName serviceType description")
      .lean();

    const results = [];

    for (const s of shifts) {
      const occs = (s.occurrences || []).filter((o) =>
        o.entries?.some((e) => String(e.officer) === String(officerId))
      );

      const withFlags = occs.map((o) => {
        const oDateOnly = asDateOnly(o.date);
        const isToday = oDateOnly.getTime() === todayUtc.getTime();
        const isYesterday = oDateOnly.getTime() === yesterdayUtc.getTime();

        const entriesAll = o.entries || [];
        const entriesMine = entriesAll.filter(
          (e) => String(e.officer) === String(officerId)
        );

        const isCurrentTodayOfficer =
          isToday &&
          entriesMine.some((e) => isNowWithinWindow(e.start, e.end, hhmm));
        const isCurrentTodayAny =
          isToday &&
          entriesAll.some((e) => isNowWithinWindow(e.start, e.end, hhmm));
        const isOvernightCarry =
          isYesterday &&
          entriesAll.some(
            (e) =>
              isOvernight(e.start, e.end) &&
              isNowWithinWindow(e.start, e.end, hhmm)
          );

        const isCurrent =
          isCurrentTodayOfficer || isCurrentTodayAny || isOvernightCarry;

        if (debug) {
          console.log(
            "occ:",
            oDateOnly.toISOString().slice(0, 10),
            "| isToday:",
            isToday,
            "| isYesterday:",
            isYesterday,
            "| now:",
            hhmm,
            "| mine:",
            entriesMine
              .map((e) => `${normalizeHHMM(e.start)}-${normalizeHHMM(e.end)}`)
              .join(", "),
            "| any:",
            entriesAll
              .slice(0, 8)
              .map((e) => `${normalizeHHMM(e.start)}-${normalizeHHMM(e.end)}`)
              .join(", "),
            "| isCurrentTodayOfficer:",
            isCurrentTodayOfficer,
            "| isCurrentTodayAny:",
            isCurrentTodayAny,
            "| carryOver:",
            isOvernightCarry
          );
        }

        return {
          date: o.date,
          status: o.status,
          isToday,
          isCurrent,
          entries: entriesMine.map(
            ({ start, end, durationMin, durationHours, dayCostOfficer }) => ({
              start: normalizeHHMM(start) || start,
              end: normalizeHHMM(end) || end,
              durationMin,
              durationHours,
              dayCostOfficer,
            })
          ),
        };
      });

      let trimmed = withFlags;
      if (when === "today") {
        trimmed = withFlags.filter((o) => o.isToday);
      } else if (when === "current") {
        trimmed = withFlags.filter((o) => o.isCurrent);
      } else if (when === "upcoming") {
        trimmed = withFlags.filter(
          (o) => asDateOnly(o.date).getTime() > todayUtc.getTime()
        );
      }

      if (debug) {
        console.log("---- Shift", String(s._id));
        console.log(
          "tz:",
          tz,
          "todayTZ:",
          `${y}-${pad2(m)}-${pad2(d)}`,
          "HH:mm:",
          hhmm
        );
        withFlags.forEach((o) => {
          console.log(
            "occ dbg:",
            asDateOnly(o.date).toISOString().slice(0, 10),
            "| isToday:",
            o.isToday,
            "| isCurrent:",
            o.isCurrent,
            "| kept:",
            trimmed.includes(o),
            "| entries:",
            o.entries.map((e) => `${e.start}-${e.end}`).join(", ")
          );
        });
      }

      if (trimmed.length === 0) continue;

      const serviceLite = s.service
        ? {
            id: String(s.service._id || s.service.id),
            name: s.service.serviceName || "",
            type: s.service.serviceType || "",
            description: s.service.description || "",
          }
        : null;

      results.push({
        id: s._id,
        clientId: s.clientId,
        site: s.site,
        service: serviceLite,
        date: s.date,
        status: s.status,
        occurrences: trimmed,
      });
    }

    res.json({ data: results });
  } catch (err) {
    next(err);
  }
};

/** GET /api/officer/shifts/:shiftId/occurrences/:date (date = YYYY-MM-DD) */
exports.getShiftOccurrenceDetail = async (req, res, next) => {
  try {
    const officerId = req.user.id;
    const { shiftId, date } = req.params;
    const occDate = asDateOnly(date);

    const shift = await Shift.findById(shiftId)
      .populate("site", "siteName address city postalCode latitude longitude")
      .populate("service", "serviceName serviceType description")
      .lean();

    if (!shift) return res.status(404).json({ message: "Shift not found" });

    const { occurrence, entries } = getOfficerEntriesForDate(
      shift,
      officerId,
      occDate
    );

    if (!occurrence)
      return res.status(404).json({ message: "Occurrence not found for date" });
    if (!entries.length)
      return res
        .status(403)
        .json({ message: "You are not assigned to this occurrence" });

    const activity = await OfficerShiftActivity.findOne({
      shift: shift._id,
      officer: officerId,
      occurrenceDate: occDate,
    })
      .populate("incidentReports")
      .populate("patrolScans")
      .lean();

    const serviceLite = shift.service
      ? {
          id: String(shift.service._id || shift.service.id),
          name: shift.service.serviceName || "",
          type: shift.service.serviceType || "",
          description: shift.service.description || "",
        }
      : null;

    // NEW: occurrence-level toggles (raw + effective)
    const occEnableCheck =
      typeof occurrence.enableCheckCall === "boolean"
        ? occurrence.enableCheckCall
        : undefined;
    const occEnablePatrol =
      typeof occurrence.enablePatrolScan === "boolean"
        ? occurrence.enablePatrolScan
        : undefined;

    const effectiveEnableCheckCall =
      typeof occEnableCheck === "boolean"
        ? occEnableCheck
        : !!shift.enableCheckCall;

    const effectiveEnablePatrolScan =
      typeof occEnablePatrol === "boolean"
        ? occEnablePatrol
        : !!shift.enablePatrolScan;

    res.json({
      data: {
        shift: {
          id: shift._id,
          site: shift.site,
          service: serviceLite,
          date: shift.date,
          status: shift.status,
          // Top-level (defaults)
          enableCheckCall: !!shift.enableCheckCall,
          enablePatrolScan: !!shift.enablePatrolScan,
          ownerCanViewShiftLog: !!shift.ownerCanViewShiftLog,
        },
        occurrence: {
          date: occurrence.date,
          status: occurrence.status,

          // NEW: expose raw + effective occurrence toggles
          enableCheckCall: occEnableCheck, // may be undefined if not overridden
          enablePatrolScan: occEnablePatrol, // may be undefined if not overridden
          effectiveEnableCheckCall, // always boolean
          effectiveEnablePatrolScan, // always boolean

          entries: entries.map(
            ({ start, end, durationMin, durationHours, dayCostOfficer }) => ({
              start: normalizeHHMM(start) || start,
              end: normalizeHHMM(end) || end,
              durationMin,
              durationHours,
              dayCostOfficer,
            })
          ),
        },
        activity: activity || null,
      },
    });
  } catch (err) {
    next(err);
  }
};

/** POST /api/officer/shifts/:shiftId/occurrences/:date/start?tz=Asia/Karachi */
exports.startShift = async (req, res, next) => {
  try {
    const officerId = req.user.id;
    const { shiftId, date } = req.params;
    const tz = req.query.tz || "UTC"; // read device/site TZ
    const occDate = asDateOnly(date);

    const shift = await Shift.findById(shiftId);
    if (!shift) return res.status(404).json({ message: "Shift not found" });

    const { occurrence, entries } = getOfficerEntriesForDate(
      shift,
      officerId,
      occDate
    );

    if (!occurrence || !entries.length) {
      return res
        .status(403)
        .json({ message: "Not assigned for this occurrence." });
    }

    // ⛔ RULE: cannot book on before your planned start window
    // Find earliest planned start among THIS officer's entries (HH:mm)
    const earliestStartHHMM = minStartHHMM(entries);
    if (earliestStartHHMM) {
      const { hhmm } = tzPartsNow(tz); // current local HH:mm for tz
      const nowMin = toMinutes(hhmm);
      const startMin = toMinutes(earliestStartHHMM);

      if (nowMin < startMin) {
        // Professional, user-friendly message
        return res.status(400).json({
          message: `You're a bit early. Your shift starts at ${earliestStartHHMM} (${tz}). Please reach the site and start at the scheduled time.`,
          details: { earliestStartHHMM, nowHHMM: hhmm, tz },
        });
      }
    }

    // ✅ Per-officer activity only
    const activity = await ensureActivity({
      shift,
      officerId,
      occurrenceDate: occDate,
    });

    if (activity.status === "not-started") {
      activity.status = "in-progress";
      activity.startedAt = new Date();
      await activity.save();
    }

    // ✅ Also update the occurrence + shift status when an officer starts
    // Mark this occurrence as in-progress if it isn't already completed
    const occIdx = (shift.occurrences || []).findIndex(
      (o) => asDateOnly(o.date).getTime() === occDate.getTime()
    );
    if (occIdx >= 0) {
      const occDoc = shift.occurrences[occIdx];
      if (occDoc.status !== "completed") {
        occDoc.status = "in-progress";
      }
    }

    // If any occurrence is in-progress (or completed), set shift.status accordingly
    // - If one occurrence is in-progress and shift was "scheduled", mark shift "in-progress"
    // - Do NOT downgrade a completed shift
    if (shift.status !== "completed") {
      const anyInProgress = shift.occurrences.some(
        (o) => o.status === "in-progress"
      );
      if (anyInProgress && shift.status === "scheduled") {
        shift.status = "in-progress";
      }
    }

    await shift.save();

    // 🔔 Push to site owner (book on)
    try {
      const officer = await Officer.findById(officerId)
        .select("staffName email")
        .lean();
      await sendOwnerPushForShift(
        shift,
        "Shift started",
        `${officer?.staffName || "An officer"} started their shift`,
        {
          type: "book_on",
          tz,
          shiftId: String(shift._id),
          officerId: String(officerId),
          occurrenceDate: occDate.toISOString().slice(0, 10),
        }
      );
    } catch (e) {
      console.warn("owner push (book_on) failed:", e?.message || e);
    }

    return res.json({
      message: "Shift started",
      data: {
        activityId: activity._id,
        status: activity.status,
        occurrenceDate: occDate,
        shiftId: shift._id,
      },
    });
  } catch (err) {
    next(err);
  }
};

/** POST /api/officer/shifts/:shiftId/occurrences/:date/complete */
exports.completeShift = async (req, res, next) => {
  try {
    const officerId = req.user.id;
    const { shiftId, date } = req.params;
    const tz = req.query.tz || "UTC";
    const occDate = asDateOnly(date); // UTC date-only (00:00)

    const shift = await Shift.findById(shiftId);
    if (!shift) return res.status(404).json({ message: "Shift not found" });

    const { occurrence, entries } = getOfficerEntriesForDate(
      shift,
      officerId,
      occDate
    );
    if (!occurrence || !entries.length) {
      return res
        .status(403)
        .json({ message: "Not assigned for this occurrence" });
    }

    function parseHM(s) {
      const m = /^(\d{2}):(\d{2})$/.exec((s || "").trim());
      if (!m) return null;
      return { hh: Number(m[1]), mm: Number(m[2]) };
    }

    const ymd = toYMD(occDate); // "YYYY-MM-DD"
    let latestEndUtc = null;

    for (const ent of entries) {
      const ps = parseHM(ent.start);
      const pe = parseHM(ent.end);
      if (!ps || !pe) continue;

      // build local (site/officer TZ) times using Luxon
      const startLocal = DateTime.fromISO(
        `${ymd}T${String(ps.hh).padStart(2, "0")}:${String(ps.mm).padStart(
          2,
          "0"
        )}:00`,
        { zone: tz }
      );
      let endLocal = DateTime.fromISO(
        `${ymd}T${String(pe.hh).padStart(2, "0")}:${String(pe.mm).padStart(
          2,
          "0"
        )}:00`,
        { zone: tz }
      );

      // overnight: if end <= start in local time, push end to next day (local)
      if (endLocal <= startLocal) {
        endLocal = endLocal.plus({ days: 1 });
      }

      const endUtc = endLocal.toUTC().toJSDate();

      if (!latestEndUtc || endUtc > latestEndUtc) {
        latestEndUtc = endUtc;
      }
    }

    // Enforce not-before rule
    if (latestEndUtc && new Date() < latestEndUtc) {
      return res.status(400).json({
        message: "Too early to book off. Please wait until the shift end time.",
        details: { latestEndISO: latestEndUtc.toISOString() },
      });
    }

    // Proceed with completion (unchanged below)
    const activity = await ensureActivity({
      shift,
      officerId,
      occurrenceDate: occDate,
    });
    activity.status = "completed";
    activity.completedAt = new Date();
    await activity.save();

    const allActs = await OfficerShiftActivity.find({
      shift: shift._id,
      occurrenceDate: occDate,
    }).lean();

    const assignedOfficerIds = new Set(
      (occurrence.entries || []).map((e) => String(e.officer))
    );
    const completions = new Set(
      allActs
        .filter((a) => a.status === "completed")
        .map((a) => String(a.officer))
    );

    const allCompleted = [...assignedOfficerIds].every((id) =>
      completions.has(id)
    );
    if (allCompleted) occurrence.status = "completed";

    const everyOccurrenceCompleted = shift.occurrences.every(
      (o) => o.status === "completed"
    );
    if (everyOccurrenceCompleted) shift.status = "completed";

    await shift.save();

    // 🔔 Push to site owner (book off)
    try {
      const officer = await Officer.findById(officerId)
        .select("staffName email")
        .lean();
      await sendOwnerPushForShift(
        shift,
        "Shift completed",
        `${officer?.staffName || "An officer"} completed their shift`,
        {
          type: "book_off",
          tz,
          shiftId: String(shift._id),
          officerId: String(officerId),
          occurrenceDate: occDate.toISOString().slice(0, 10),
        }
      );
    } catch (e) {
      console.warn("owner push (book_off) failed:", e?.message || e);
    }

    res.json({
      message: "Shift completed",
      data: { activityId: activity._id },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/officer/shifts/:shiftId/occurrences/:date/check-call
 * Body: { note?, employeeCode? }
 * - Respects shift.enableCheckCall
 * - If employeeCode provided, validates against Officer.employeeCode
 */
exports.addCheckCall = async (req, res, next) => {
  try {
    const officerId = req.user.id;
    const { shiftId, date } = req.params;
    const { note, employeeCode } = req.body || {};
    const occDate = asDateOnly(date);

    const shift = await Shift.findById(shiftId);
    if (!shift) return res.status(404).json({ message: "Shift not found" });

    if (shift.enableCheckCall === false) {
      return res
        .status(400)
        .json({ message: "Check Call is disabled for this shift" });
    }

    const { occurrence, entries } = getOfficerEntriesForDate(
      shift,
      officerId,
      occDate
    );
    if (!occurrence || !entries.length) {
      return res
        .status(403)
        .json({ message: "Not assigned for this occurrence" });
    }

    // Optional employeeCode verification
    if (typeof employeeCode !== "undefined") {
      const me = await Officer.findById(officerId)
        .select("employeeCode")
        .lean();
      if (
        !me?.employeeCode ||
        String(me.employeeCode).trim() !== String(employeeCode).trim()
      ) {
        return res.status(403).json({ message: "Invalid employee code" });
      }
    }

    const activity = await ensureActivity({
      shift,
      officerId,
      occurrenceDate: occDate,
    });
    activity.checkCalls.push({
      at: new Date(),
      note: note || "",
      ...(typeof employeeCode !== "undefined"
        ? { employeeCodeVerified: true }
        : {}),
    });
    await activity.save();

    res.json({
      message: "Check call logged",
      data: { activityId: activity._id },
    });
  } catch (err) {
    next(err);
  }
};

/** POST /api/mobile/officer/incidents */
exports.createIncident = async (req, res, next) => {
  const printErr = (tag, err, extra = {}) => {
    console.error("[INCIDENT_CREATE_DEBUG]", tag, {
      METHOD: req?.method,
      URL: req?.originalUrl,
      USER_ID: req?.user?.id ?? req?.user?._id ?? req?.user,
      AUTH_HEADER_PRESENT: Boolean(req?.headers?.authorization),
      ...extra,
      MESSAGE: err?.message,
      STACK: err?.stack,
      NAME: err?.name,
    });
  };

  try {
    // ✅ AUTH GUARD
    if (!req.user) {
      printErr("AUTH_MISSING", null, {
        HEADER_AUTH_PREFIX:
          (req.headers.authorization || "").slice(0, 12) + "…",
      });
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Support id/_id or raw ObjectId
    const officerId = req.user.id || req.user._id || req.user;

    const {
      title,
      notes,
      location,
      securityLevel,
      shiftId,
      occurrenceDate,
      site: siteFromBody,
    } = req.body;

    // ACTIONTAKEN CAN ARRIVE AS JSON STRING OR CSV
    let actionTaken = [];
    if (typeof req.body.actionTaken === "string") {
      try {
        actionTaken = JSON.parse(req.body.actionTaken);
      } catch (e) {
        printErr("ACTION_TAKEN_JSON_PARSE_FAILED", e, {
          RAW_ACTION_TAKEN_PREVIEW: req.body.actionTaken?.slice(0, 200),
        });
        actionTaken = req.body.actionTaken
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
    } else if (Array.isArray(req.body.actionTaken)) {
      actionTaken = req.body.actionTaken;
    }

    // RESOLVE SITEID
    let siteId = siteFromBody;
    if (!siteId && shiftId && occurrenceDate) {
      try {
        const shift = await Shift.findById(shiftId);
        if (shift) siteId = shift.site;
      } catch (e) {
        printErr("SHIFT_LOOKUP_FAILED", e, { SHIFT_ID: shiftId });
      }
    }
    if (!siteId) {
      return res.status(400).json({
        message: "Site is required (pass site or shiftId+occurrenceDate)",
      });
    }

    // UPLOAD MEDIA (IF ANY)
    const files = Array.isArray(req.files) ? req.files : [];
    const failedUploads = [];
    const uploadedMedia = await Promise.all(
      files.map(async (file) => {
        try {
          const safeName = file.originalname.replace(/[^\w.\- ]+/g, "_");
          const key = `incidents/${siteId}/${uuidv4()}-${safeName}`;
          const { url, path } = await uploadBuffer(
            file.buffer,
            key,
            file.mimetype || "application/octet-stream"
          );
          return {
            url,
            contentType: file.mimetype,
            size: file.size,
            originalName: file.originalname,
            storagePath: path,
          };
        } catch (e) {
          printErr("MEDIA_UPLOAD_FAILED", e, {
            ORIGINAL_NAME: file?.originalname,
            SIZE: file?.size,
            MIMETYPE: file?.mimetype,
          });
          failedUploads.push({
            originalName: file?.originalname,
            reason: e?.message,
          });
          return null; // skip this file
        }
      })
    ).then((arr) => arr.filter(Boolean));

    // CREATE INCIDENT  (⚠️ note enum below)
    let incident;
    try {
      incident = await IncidentReport.create({
        officer: officerId,
        site: siteId,
        title,
        notes,
        location,
        securityLevel, // your schema only allows "low" | "medium" | "high"
        actionTaken,
        media: uploadedMedia,
        occurrenceDate: occurrenceDate || undefined,
      });
    } catch (e) {
      printErr("INCIDENT_CREATE_FAILED", e, {
        SITE_ID: siteId,
        OFFICER_ID: officerId,
      });
      throw e;
    }

    // LINK TO SHIFT ACTIVITY IF PROVIDED
    if (shiftId && occurrenceDate) {
      try {
        const shift = await Shift.findById(shiftId);
        if (shift) {
          const act = await ensureActivity({
            shift,
            officerId,
            occurrenceDate,
          });
          act.incidentReports.push(incident._id);
          await act.save();
        }
      } catch (e) {
        printErr("ACTIVITY_LINK_FAILED", e, {
          SHIFT_ID: shiftId,
          INCIDENT_ID: incident?._id,
        });
      }
    }

    res.status(201).json({
      message: "Incident reported",
      data: incident,
      ...(failedUploads.length ? { failedUploads } : {}),
    });
  } catch (err) {
    printErr("UNHANDLED_CREATE_INCIDENT_ERROR", err);
    next(err);
  }
};

/**
 * POST /api/officer/patrol-scan
 * Body: {
 *   site, lat, lng, scannedAt?,
 *   shiftId?, occurrenceDate?,
 *   checkpointId?, checkpointLabel?
 * }
 *
 * Rules:
 *  - Enforces shift.enablePatrolScan when shiftId is provided
 *  - Validates radius (≤ 5 m) using QR point coords when available; site coords otherwise
 *  - Saves ScanHistory and links to OfficerShiftActivity when shift context provided
 */

// controllers/officerMobileController.js (or your officerShiftController.js)

exports.createPatrolScan = async (req, res, next) => {
  try {
    const officerId = req.user.id;

    const {
      site: siteId,
      lat,
      lng,
      scannedAt,
      shiftId,
      occurrenceDate,
      isWithinRadius, // boolean from client (we store as-is)
      deltaMeters, // number from client (store as-is)
      checkpointId, // optional: _id of Site.qrPoints[]
      checkpointLabel, // optional: human label (fallback if point has no title)
      scannedSiteId, // optional: site id encoded in QR (recommended)
    } = req.body || {};

    // Basic validation
    if (!siteId) {
      return res.status(400).json({ message: "site is required" });
    }
    if (typeof lat !== "number" || typeof lng !== "number") {
      return res.status(400).json({ message: "lat and lng must be numbers" });
    }

    // If the app decoded a site id from QR, enforce it matches the provided site
    if (scannedSiteId && String(scannedSiteId) !== String(siteId)) {
      return res.status(400).json({
        message: "QR code does not belong to this site (site mismatch).",
        details: { scannedSiteId, siteId },
      });
    }

    // If shift context is provided, honor patrol toggle
    if (shiftId) {
      const shift = await Shift.findById(shiftId).select("enablePatrolScan");
      if (!shift) return res.status(404).json({ message: "Shift not found" });
      if (shift.enablePatrolScan === false) {
        return res
          .status(400)
          .json({ message: "Patrol Scan is disabled for this shift" });
      }
    }

    // Validate that checkpointId (if provided) actually belongs to the same site
    let resolvedLabel = checkpointLabel || null;

    if (checkpointId) {
      // Find the site that owns this qrPoints subdoc
      const owner = await Site.findOne({ "qrPoints._id": checkpointId })
        .select("_id qrPoints.$")
        .lean();

      if (!owner) {
        return res.status(400).json({
          message: "QR checkpoint not found.",
          details: { checkpointId },
        });
      }

      // Enforce: the checkpoint must belong to the provided site
      if (String(owner._id) !== String(siteId)) {
        return res.status(400).json({
          message: "QR checkpoint does not belong to the provided site.",
          details: {
            checkpointId,
            providedSiteId: siteId,
            ownerSiteId: owner._id,
          },
        });
      }

      // Use the actual QR point title if we don't already have a label
      const point = (owner.qrPoints && owner.qrPoints[0]) || null;
      if (!resolvedLabel && point && point.title) {
        resolvedLabel = point.title;
      }
    }

    // Create the scan (no radius enforcement here)
    const scan = await ScanHistory.create({
      officer: officerId,
      site: siteId,
      lat,
      lng,
      scannedAt: scannedAt ? new Date(scannedAt) : new Date(),
      shift: shiftId || undefined,
      occurrenceDate: occurrenceDate ? asDateOnly(occurrenceDate) : undefined,
      isWithinRadius:
        typeof isWithinRadius === "boolean" ? isWithinRadius : undefined,
      deltaMeters: typeof deltaMeters === "number" ? deltaMeters : undefined,
      checkpointId: checkpointId || undefined,
      checkpointLabel: resolvedLabel || checkpointId || null,
    });

    // Link to activity if shift context provided
    if (shiftId && occurrenceDate) {
      const shift = await Shift.findById(shiftId);
      if (shift) {
        const act = await ensureActivity({ shift, officerId, occurrenceDate });
        act.patrolScans.push(scan._id);
        await act.save();
      }
    }

    return res.status(201).json({
      message: "Patrol scan saved",
      data: {
        id: String(scan._id),
        site: String(scan.site),
        lat: scan.lat,
        lng: scan.lng,
        scannedAt: scan.scannedAt,
        isWithinRadius: scan.isWithinRadius ?? null,
        deltaMeters: scan.deltaMeters ?? null,
        checkpointId: scan.checkpointId ?? null,
        checkpointLabel: scan.checkpointLabel ?? null,
        shift: scan.shift ? String(scan.shift) : null,
        occurrenceDate: scan.occurrenceDate || null,
      },
    });
  } catch (err) {
    console.error("[createPatrolScan] error:", err);
    next(err);
  }
};

/** ========= 1) Upcoming shifts =========
 * GET /api/officer/shifts/upcoming?tz=...
 */
exports.listUpcomingShifts = async (req, res, next) => {
  try {
    const officerId = req.user.id;
    const tz = req.query.tz || "UTC";
    const { todayUtc } = tzPartsNow(tz);

    const shifts = await Shift.find({
      "occurrences.entries.officer": officerId,
      "occurrences.date": { $gt: todayUtc },
    })
      .populate("site", "siteName address city postalCode latitude longitude")
      .populate("service", "serviceName serviceType description")
      .lean();

    const data = [];
    for (const s of shifts) {
      const occs = (s.occurrences || []).filter((o) => {
        const d = asDateOnly(o.date);
        const mine = (o.entries || []).filter(
          (e) => String(e.officer) === String(officerId)
        );
        return mine.length && d.getTime() > todayUtc.getTime();
      });
      if (!occs.length) continue;

      const serviceLite = s.service
        ? {
            id: String(s.service._id || s.service.id),
            name: s.service.serviceName || "",
            type: s.service.serviceType || "",
            description: s.service.description || "",
          }
        : null;

      data.push({
        id: s._id,
        clientId: s.clientId,
        site: s.site,
        service: serviceLite,
        date: s.date,
        status: s.status,
        occurrences: occs.map((o) => ({
          date: o.date,
          status: o.status,
          entries: (o.entries || [])
            .filter((e) => String(e.officer) === String(officerId))
            .map(
              ({ start, end, durationMin, durationHours, dayCostOfficer }) => ({
                start: normalizeHHMM(start) || start,
                end: normalizeHHMM(end) || end,
                durationMin,
                durationHours,
                dayCostOfficer,
              })
            ),
        })),
      });
    }

    res.json({ data });
  } catch (err) {
    next(err);
  }
};

/** ========= 2) Completed shifts (OFFICER-SCOPED) =========
 * GET /api/officer/shifts/completed
 */
exports.listCompletedShifts = async (req, res, next) => {
  try {
    const officerId = String(req.user.id);
    console.log("🔎 [CompletedList] officerId:", officerId);

    const shifts = await Shift.find({
      "occurrences.status": "completed",
      "occurrences.entries.officer": req.user.id,
    })
      .populate("site", "siteName address city postalCode latitude longitude")
      .populate("service", "serviceName serviceType description")
      .lean();

    console.log("🔎 [CompletedList] candidate shifts:", shifts.length);

    const data = [];

    for (const s of shifts) {
      const occsCompletedWithMe = (s.occurrences || []).filter((o) => {
        if (o?.status !== "completed") return false;
        return (o.entries || []).some((e) => String(e.officer) === officerId);
      });
      if (!occsCompletedWithMe.length) continue;

      const serviceLite = s.service
        ? {
            id: String(s.service._id || s.service.id),
            name: s.service.serviceName || "",
            type: s.service.serviceType || "",
            description: s.service.description || "",
          }
        : null;

      const occurrences = occsCompletedWithMe.map((o) => {
        const mine = entriesForOfficerStrict(o, officerId);

        const startHHMM = minStartHHMM(mine);
        const endHHMM = maxEndHHMM(mine);
        const totalHours = sumBy(mine, (e) => e.durationHours);
        const totalCost = sumBy(mine, (e) => e.dayCostOfficer);

        return {
          date: o.date,
          status: o.status,
          window: { start: startHHMM, end: endHHMM },
          entries: mine.map(
            ({ start, end, durationMin, durationHours, dayCostOfficer }) => ({
              start: normalizeHHMM(start) || start,
              end: normalizeHHMM(end) || end,
              durationMin,
              durationHours,
              dayCostOfficer,
            })
          ),
          summary: {
            hours: totalHours,
            costGBP: totalCost,
          },
        };
      });

      const shiftHours = occurrences.reduce(
        (acc, o) => acc + (Number(o?.summary?.hours) || 0),
        0
      );
      const shiftCost = occurrences.reduce(
        (acc, o) => acc + (Number(o?.summary?.costGBP) || 0),
        0
      );

      data.push({
        id: s._id,
        clientId: s.clientId || null,
        site: s.site || null,
        service: serviceLite,
        date: s.date,
        status: s.status,
        totals: { hours: shiftHours, costGBP: shiftCost },
        occurrences,
      });
    }

    console.log("✅ [CompletedList] returning", data.length, "shift(s)");
    return res.json({ data });
  } catch (err) {
    console.error("💥 [CompletedList] Error:", err);
    return next(err);
  }
};

/** ========= 3) Missed shifts (with debug) =========
 * GET /api/officer/shifts/missed?tz=...&debug=0|1
 */
exports.listMissedShifts = async (req, res, next) => {
  try {
    const officerId = req.user.id;
    const tz = req.query.tz || "UTC";
    const debug = req.query.debug === "1";

    const { hhmm, todayUtc } = tzPartsNow(tz);
    const yesterdayUtc = addDaysUTC(todayUtc, -1);

    dlog(
      debug,
      "\n[missed] tz:",
      tz,
      "nowHHMM:",
      hhmm,
      "todayUtc:",
      fmtYMD(todayUtc)
    );

    const shifts = await Shift.find({
      "occurrences.date": { $lte: todayUtc },
      "occurrences.entries": { $exists: true, $ne: [] },
    })
      .populate("site", "siteName address city postalCode latitude longitude")
      .populate("service", "serviceName serviceType description")
      .lean();

    dlog(debug, "[missed] shifts scanned:", shifts.length);

    const data = [];

    for (const s of shifts) {
      const sid = String(s._id);
      const occs = (s.occurrences || []).filter(
        (o) => (o.entries || []).length
      );
      if (!occs.length) {
        dlog(debug, `- shift ${sid}: no occurrences with entries`);
        continue;
      }

      const missedOccs = [];

      dlog(
        debug,
        `- shift ${sid}: occs:`,
        occs.length,
        "| site:",
        s.site?.siteName,
        "| svc:",
        s.service?.serviceName
      );

      for (const o of occs) {
        const oDate = asDateOnly(o.date);
        const dbg = [];

        dbg.push(
          `occ=${fmtYMD(oDate)}`,
          `occStatus=${o.status || "-"}`,
          `entries=${(o.entries || []).length}`
        );

        if (o.status === "completed") {
          dbg.push("skip:occurrence is completed");
          dlog(debug, `  •`, dbg.join(" | "));
          continue;
        }

        const mineStrict = entriesForOfficerStrict(o, officerId);
        const mine = mineStrict.length
          ? mineStrict
          : entriesForOfficerLoose(s, o, officerId);
        dbg.push(`mineStrict=${mineStrict.length}`, `mineLoose=${mine.length}`);

        if (!mine.length) {
          dbg.push("skip:no entries attributable to this officer");
          dlog(debug, `  •`, dbg.join(" | "));
          continue;
        }

        const carry =
          oDate.getTime() === yesterdayUtc.getTime() &&
          (o.entries || []).some((e) => isOvernight(e.start, e.end)) &&
          (o.entries || []).some((e) =>
            isNowWithinWindow(e.start, e.end, hhmm)
          );
        dbg.push(`carry=${carry}`);
        if (carry) {
          dbg.push("skip:overnight carry covering now");
          dlog(debug, `  •`, dbg.join(" | "));
          continue;
        }

        const act = await OfficerShiftActivity.findOne({
          shift: s._id,
          officer: officerId,
          occurrenceDate: oDate,
        })
          .select("status startedAt completedAt")
          .lean();

        dbg.push(`act=${act?.status || "none"}`);

        if (oDate.getTime() < todayUtc.getTime()) {
          const isMissed =
            !act ||
            act.status === "not-started" ||
            act.status === "in-progress";
          dbg.push(`pastDate=true`, `missed=${isMissed}`);
          if (isMissed) {
            const chosen = mine.length ? mine : o.entries || [];
            missedOccs.push({
              date: o.date,
              status: "missed",
              entries: chosen.map(
                ({
                  start,
                  end,
                  durationMin,
                  durationHours,
                  dayCostOfficer,
                }) => ({
                  start: normalizeHHMM(start) || start,
                  end: normalizeHHMM(end) || end,
                  durationMin,
                  durationHours,
                  dayCostOfficer,
                })
              ),
              planned: plannedWindowsFor(s, o, mine),
              activity: act || null,
              ...(debug ? { __debug: dbg } : {}),
            });
            dlog(debug, `  •`, dbg.join(" | "));
          } else {
            dlog(debug, `  •`, dbg.join(" | "), "| skip:not missed");
          }
          continue;
        }

        if (oDate.getTime() === todayUtc.getTime()) {
          const lastEnd = maxEndHHMM(mine.length ? mine : o.entries || []);
          const nowPastEnd =
            lastEnd &&
            HHMM_STRICT.test(lastEnd) &&
            toMinutes(hhmm) > toMinutes(lastEnd);
          const isMissed = nowPastEnd && (!act || act.status !== "completed");
          dbg.push(
            `today=true`,
            `lastEnd=${lastEnd || "-"}`,
            `nowPastEnd=${!!nowPastEnd}`,
            `missed=${isMissed}`
          );

          if (isMissed) {
            const planned = plannedWindowsFor(s, o, mine);
            missedOccs.push({
              date: o.date,
              status: "missed",
              planned,
              activity: act || null,
              ...(debug ? { __debug: dbg } : {}),
            });
            dlog(debug, `  •`, dbg.join(" | "));
          } else {
            dlog(debug, `  •`, dbg.join(" | "), "| skip:not missed");
          }
        }
      }

      if (missedOccs.length) {
        const serviceLite = s.service
          ? {
              id: String(s.service._id || s.service.id),
              name: s.service.serviceName || "",
              type: s.service.serviceType || "",
              description: s.service.description || "",
            }
          : null;

        data.push({
          id: s._id,
          clientId: s.clientId,
          site: s.site,
          service: serviceLite,
          date: s.date,
          status: s.status,
          occurrences: missedOccs,
          ...(debug
            ? {
                __shiftDebug: {
                  officers: s.officers?.map((x) => String(x.officer)),
                  occCount: (s.occurrences || []).length,
                },
              }
            : {}),
        });

        dlog(
          debug,
          `=> shift ${String(s._id)} MISSED ${missedOccs.length} occurrence(s)`
        );
      } else {
        dlog(debug, `=> shift ${String(s._id)}: no missed occurrences`);
      }
    }

    dlog(debug, "[missed] done; result shifts:", data.length);
    res.json({ data });
  } catch (err) {
    next(err);
  }
};

/** ========= 4) Completed shift HISTORY (book on/off + logs) =========
 * GET /api/officer/shifts/:shiftId/occurrences/:date/history
 */
exports.getCompletedShiftHistory = async (req, res, next) => {
  try {
    const officerId = String(req.user.id);
    const { shiftId, date: dateParam } = req.params;
    const requestedDateRaw = dateParam || req.query.date;

    if (!requestedDateRaw) {
      return res.status(400).json({ error: "Date is required (YYYY-MM-DD)" });
    }

    const target = asDateOnly(requestedDateRaw);
    if (isNaN(target?.getTime?.())) {
      return res
        .status(400)
        .json({ error: "Invalid date format (YYYY-MM-DD)" });
    }
    const targetYmd = toYMD(target);

    const shift = await Shift.findById(shiftId)
      .populate("site", "siteName address city postalCode latitude longitude")
      .populate("service", "serviceName serviceType description")
      .lean();

    if (!shift) return res.status(404).json({ error: "Shift not found" });

    let occurrence = (shift.occurrences || []).find(
      (o) => toYMD(o.date) === targetYmd
    );
    if (!occurrence) {
      const minus1 = toYMD(new Date(target.getTime() - 24 * 3600 * 1000));
      const plus1 = toYMD(new Date(target.getTime() + 24 * 3600 * 1000));
      occurrence = (shift.occurrences || []).find((o) => {
        const y = toYMD(o.date);
        return y === minus1 || y === plus1;
      });
      if (!occurrence) {
        return res.status(404).json({
          error: "No occurrence for the given date",
          available: (shift.occurrences || []).map((o) => toYMD(o.date)),
        });
      }
    }

    // strict + loose matching
    const mineStrict = entriesForOfficerStrict(occurrence, officerId);
    const mine = mineStrict.length
      ? mineStrict
      : entriesForOfficerLoose(shift, occurrence, officerId);

    // ✅ choose the same list consistently for window, summary, and entries
    const listForUI = mine.length ? mine : occurrence.entries || [];

    const startHHMM = minStartHHMM(listForUI);
    const endHHMM = maxEndHHMM(listForUI);
    const totalHours = sumBy(listForUI, (e) => e.durationHours);
    const totalCost = sumBy(listForUI, (e) => e.dayCostOfficer);

    const activity = await getActivityDoc(
      shift._id,
      officerId,
      occurrence.date
    );

    // Map service to a lite shape
    const serviceLite = shift.service
      ? {
          id: String(shift.service._id || shift.service.id),
          name: shift.service.serviceName || "",
          type: shift.service.serviceType || "",
          description: shift.service.description || "",
        }
      : null;

    // 🔧 IMPORTANT MAPPINGS for Flutter:
    // - entries[*].dayCost (NOT dayCostOfficer)
    // - ISO strings for datetimes (bookOn/bookOff/checkCalls.at)
    const detailed = {
      date: occurrence.date, // ISO OK
      status: occurrence.status,
      plannedWindow: { start: startHHMM, end: endHHMM },
      entries: listForUI.map(
        ({ start, end, durationMin, durationHours, dayCostOfficer }) => ({
          start: normalizeHHMM(start) || start, // "HH:mm"
          end: normalizeHHMM(end) || end,
          durationMin,
          durationHours,
          dayCost: dayCostOfficer ?? null, // <-- renamed for Flutter model
        })
      ),
      summary: { hours: totalHours, costGBP: totalCost },
      history: activity
        ? {
            activityId: String(activity._id),
            status: activity.status,
            bookOn: activity.startedAt
              ? new Date(activity.startedAt).toISOString()
              : null,
            bookOff: activity.completedAt
              ? new Date(activity.completedAt).toISOString()
              : null,
            checkCalls: (activity.checkCalls || []).map((c) => ({
              at: c.at ? new Date(c.at).toISOString() : null,
              note: c.note || "",
            })),
            incidents: (activity.incidentReports || []).map((r) => ({
              id: String(r._id),
              title: r.title,
              notes: r.notes,
              location: r.location,
              securityLevel: r.securityLevel,
              actionTaken: r.actionTaken,
              reportedAt: r.reportedAt
                ? new Date(r.reportedAt).toISOString()
                : null,
            })),
            scans: (activity.patrolScans || []).map((s) => ({
              id: String(s._id),
              scannedAt: s.scannedAt
                ? new Date(s.scannedAt).toISOString()
                : null,
              lat: s.lat,
              lng: s.lng,
              isWithinRadius: s.isWithinRadius,
              deltaMeters: s.deltaMeters,
              checkpointLabel: s.checkpointLabel,
            })),
          }
        : {
            activityId: null,
            status: "not-started",
            bookOn: null,
            bookOff: null,
            checkCalls: [],
            incidents: [],
            scans: [],
          },
    };

    // ❗️Return in the exact root shape your Flutter service expects
    return res.json({
      shift: {
        id: String(shift._id),
        clientId: shift.clientId || null,
        site: shift.site || null,
        service: serviceLite,
        date: shift.date,
        status: shift.status,
      },
      occurrences: [detailed],
    });
  } catch (err) {
    return next(err);
  }
};
