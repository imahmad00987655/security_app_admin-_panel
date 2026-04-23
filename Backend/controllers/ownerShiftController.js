// controllers/ownerShiftController.js
const mongoose = require("mongoose");
const Site = require("../models/Site");
const Shift = require("../models/Shift");
const Officer = require("../models/Officer");
const OfficerShiftActivity = require("../models/OfficerShiftActivity");
const ScanHistory = require("../models/ScanHistory");
const IncidentReport = require("../models/IncidentReport");

// ---------------- Time helpers ----------------

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/; // strict "HH:mm"
const HHMM_LOOSE = /^([0-1]?\d|2[0-3]):[0-5]\d$/; // loose "H:mm" | "HH:mm"

function toHHMM(s) {
  if (!s) return null;
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(String(s));
  if (!m) return null;
  const hh = m[1].padStart(2, "0");
  const mm = m[2];
  return `${hh}:${mm}`;
}

/** Format "HH:mm" in a given IANA TZ from a Date-like */
function hhmmInTZ(d, tz) {
  if (!d) return null;
  const x = d instanceof Date ? d : new Date(d);
  try {
    const fmt = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: tz || "UTC",
    });
    return fmt.format(x); // "13:45"
  } catch {
    const H = String(x.getUTCHours()).padStart(2, "0");
    const M = String(x.getUTCMinutes()).padStart(2, "0");
    return `${H}:${M}`;
  }
}

/** Return a UTC ISO string or null */
function isoUTC(d) {
  return d ? new Date(d).toISOString() : null;
}

/** Normalize to UTC midnight (same rule as Shift model) */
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

function sameDateUTC(a, b) {
  return (
    a &&
    b &&
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

// ---------------- Builder helpers ----------------

function effectiveToggle(occurrenceToggle, shiftDefault) {
  if (typeof occurrenceToggle === "boolean") return occurrenceToggle;
  return !!shiftDefault;
}

/** Build entries visible to owner; normalize bookOn/bookOff to HH:mm in tz */
function buildOwnerVisibleEntries(occurrence, officerMap, tz) {
  if (!occurrence?.entries?.length) return [];
  return occurrence.entries.map((e) => {
    const officer = officerMap.get(String(e.officer)) || {};
    // If e.start/e.end are Date -> format into tz; if strings -> normalize to HH:mm
    const bookOn = HHMM_LOOSE.test(e.start)
      ? toHHMM(e.start)
      : hhmmInTZ(e.start, tz);
    const bookOff = HHMM_LOOSE.test(e.end)
      ? toHHMM(e.end)
      : hhmmInTZ(e.end, tz);

    return {
      officerId: String(e.officer),
      officerName: officer.staffName || "Unknown",
      bookOn,
      bookOff,
    };
  });
}

// ---------------- Controller ----------------

/**
 * GET /owner-shifts/owner/sites/:siteId/shifts
 * Query:
 *   - view: today | upcoming | completed | all (default today)
 *   - date: YYYY-MM-DD (reference for "today"; default now UTC)
 *   - tz:   IANA timezone for display "HH:mm" fields (default UTC)
 */
exports.getSiteShiftsForOwner = async (req, res) => {
  try {
    const ownerId = req.user?._id || req.user?.id;
    const { siteId } = req.params;
    const { view = "today", date } = req.query;
    const tz = (req.query.tz || "UTC").trim();

    if (!ownerId) return res.status(401).json({ message: "Unauthorized" });
    if (!mongoose.isValidObjectId(siteId)) {
      return res.status(400).json({ message: "Invalid siteId" });
    }

    // Ensure the site belongs to this owner
    const site = await Site.findOne({ _id: siteId, siteOwner: ownerId })
      .select("_id")
      .lean();
    if (!site) return res.status(404).json({ message: "Site not found" });

    const todayUTC = asDateOnly(date ? asDateOnly(date) : new Date());

    // Load shifts for this site
    const shifts = await Shift.find({ site: siteId })
      .select([
        "_id",
        "site",
        "service",
        "date",
        "occurrences",
        "status",
        "enableCheckCall",
        "enablePatrolScan",
        "ownerCanViewShiftLog",
      ])
      .lean();

    if (!shifts.length) {
      const empty = { today: [], upcoming: [], completed: [] };
      return res.json(view === "all" ? empty : empty);
    }

    // Preload officer names
    const allOfficerIds = new Set();
    for (const sh of shifts) {
      for (const occ of sh.occurrences || []) {
        for (const e of occ.entries || []) {
          if (e.officer) allOfficerIds.add(String(e.officer));
        }
      }
    }
    const officers = await Officer.find({
      _id: { $in: Array.from(allOfficerIds) },
    })
      .select("_id staffName")
      .lean();
    const officerMap = new Map(officers.map((o) => [String(o._id), o]));

    const bucket = { today: [], upcoming: [], completed: [] };
    const needActivities = [];

    for (const sh of shifts) {
      for (const occ of sh.occurrences || []) {
        if (!occ?.date) continue;
        const occDate = asDateOnly(occ.date);
        const status = occ.status || "not-started";

        const cardBase = {
          shiftId: String(sh._id),
          siteId: String(sh.site),
          serviceId: String(sh.service),
          occurrenceDate: occDate.toISOString().slice(0, 10), // YYYY-MM-DD
          status,
          entries: buildOwnerVisibleEntries(occ, officerMap, tz),
        };

        if (status === "completed") {
          const canViewLogs = effectiveToggle(
            occ.ownerCanViewShiftLog,
            sh.ownerCanViewShiftLog
          );
          const canViewCheck = effectiveToggle(
            occ.enableCheckCall,
            sh.enableCheckCall
          );
          const canViewPatrol = effectiveToggle(
            occ.enablePatrolScan,
            sh.enablePatrolScan
          );

          const card = { ...cardBase };
          if (canViewLogs) {
            needActivities.push({
              shiftId: sh._id,
              occurrenceDate: occDate,
              canViewCheck,
              canViewPatrol,
              attachTo: card,
            });
          }
          bucket.completed.push(card);
        } else if (sameDateUTC(occDate, todayUTC)) {
          bucket.today.push(cardBase);
        } else if (occDate > todayUTC) {
          bucket.upcoming.push(cardBase);
        }
      }
    }

    // Attach logs for completed occurrences where allowed
    if (needActivities.length) {
      const orConds = needActivities.map((k) => ({
        shift: k.shiftId,
        occurrenceDate: k.occurrenceDate,
      }));
      const activities = await OfficerShiftActivity.find({ $or: orConds })
        .populate({ path: "officer", select: "_id staffName" })
        .populate({ path: "incidentReports", model: IncidentReport })
        .populate({ path: "patrolScans", model: ScanHistory })
        .lean();

      const keyOf = (shiftId, dateObj) =>
        `${String(shiftId)}|${asDateOnly(dateObj).toISOString().slice(0, 10)}`;
      const map = new Map();
      for (const a of activities) {
        const k = keyOf(a.shift, a.occurrenceDate);
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(a);
      }

      for (const reqItem of needActivities) {
        const k = keyOf(reqItem.shiftId, reqItem.occurrenceDate);
        const acts = map.get(k) || [];
        const logs = {
          checkCallsByOfficer: {},
          patrolScans: [],
          incidentReports: [],
        };

        for (const act of acts) {
          const officerId = String(act.officer?._id || act.officer);

          // CHECK CALLS:
          // - at: UTC ISO (stable)
          // - atLocal: "HH:mm" in requested tz (for UI convenience)
          if (reqItem.canViewCheck && Array.isArray(act.checkCalls)) {
            const arr = act.checkCalls.map((c) => ({
              at: isoUTC(c.at),
              atLocal:
                hhmmInTZ(c.at, reqItem.tz || undefined) || hhmmInTZ(c.at, tz),
              note: c.note || "",
            }));
            logs.checkCallsByOfficer[officerId] = (
              logs.checkCallsByOfficer[officerId] || []
            ).concat(arr);
          }

          // INCIDENTS:
          // - pick reportedAt if present else createdAt
          // - reportedAt: UTC ISO
          // - reportedAtLocal: "HH:mm" in tz
          if (Array.isArray(act.incidentReports)) {
            for (const ir of act.incidentReports) {
              const rep = ir.reportedAt || ir.createdAt;
              logs.incidentReports.push({
                id: String(ir._id),
                officerId,
                title: ir.title || "",
                notes: ir.notes || "",
                location: ir.location || "",
                securityLevel: ir.securityLevel || "",
                actionTaken: Array.isArray(ir.actionTaken)
                  ? ir.actionTaken
                  : [],
                media: Array.isArray(ir.media) ? ir.media : [],
                reportedAt: isoUTC(rep),
                reportedAtLocal: hhmmInTZ(rep, tz),
              });
            }
          }

          // PATROL SCANS:
          // - scannedAt: UTC ISO
          // - scannedAtLocal: "HH:mm" in tz
          if (reqItem.canViewPatrol && Array.isArray(act.patrolScans)) {
            for (const sc of act.patrolScans) {
              logs.patrolScans.push({
                id: String(sc._id),
                officerId,
                scannedAt: isoUTC(sc.scannedAt),
                scannedAtLocal: hhmmInTZ(sc.scannedAt, tz),
                checkpointLabel: sc.checkpointLabel || "",
                lat: sc.lat,
                lng: sc.lng,
                isWithinRadius: sc.isWithinRadius,
                deltaMeters: sc.deltaMeters,
              });
            }
          }
        }

        const attach = {};
        if (
          reqItem.canViewCheck &&
          Object.keys(logs.checkCallsByOfficer).length
        )
          attach.checkCallsByOfficer = logs.checkCallsByOfficer;
        if (reqItem.canViewPatrol && logs.patrolScans.length)
          attach.patrolScans = logs.patrolScans;
        if (logs.incidentReports.length)
          attach.incidentReports = logs.incidentReports;

        if (Object.keys(attach).length) reqItem.attachTo.logs = attach;
      }
    }

    // Filter by view
    let payload = bucket;
    if (view === "today")
      payload = { today: bucket.today, upcoming: [], completed: [] };
    else if (view === "upcoming")
      payload = { today: [], upcoming: bucket.upcoming, completed: [] };
    else if (view === "completed")
      payload = { today: [], upcoming: [], completed: bucket.completed };

    return res.json(payload);
  } catch (err) {
    console.error("ERROR:getSiteShiftsForOwner", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};
