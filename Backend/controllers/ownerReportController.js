// controllers/ownerReportController.js
const mongoose = require("mongoose");
const Site = require("../models/Site");
const Shift = require("../models/Shift");
const Officer = require("../models/Officer");
const OfficerShiftActivity = require("../models/OfficerShiftActivity");
const ScanHistory = require("../models/ScanHistory");
const IncidentReport = require("../models/IncidentReport");

// ------------------------- Time helpers -------------------------

// STRICT "HH:mm"
const HHMM_STRICT = /^([01]\d|2[0-3]):[0-5]\d$/;
// LOOSE "H:mm" | "HH:mm" -> we will normalize to HH:mm
const HHMM_LOOSE = /^([0-1]?\d|2[0-3]):[0-5]\d$/;

function toHHMM(s) {
  if (!s) return null;
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(String(s));
  if (!m) return null;
  const hh = m[1].padStart(2, "0");
  const mm = m[2];
  return `${hh}:${mm}`;
}

/** Format "HH:mm" in given IANA tz from a Date-like input */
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
    return fmt.format(x); // e.g. "13:45"
  } catch {
    // Fallback to UTC if tz invalid
    const H = String(x.getUTCHours()).padStart(2, "0");
    const M = String(x.getUTCMinutes()).padStart(2, "0");
    return `${H}:${M}`;
  }
}

/** UTC-only ISO string (or null) */
function isoUTC(d) {
  return d ? new Date(d).toISOString() : null;
}

/** Normalize Date or "YYYY-MM-DD" to Date at UTC midnight */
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

/** Return YYYY-MM-DD (UTC) for a Date-like */
const isoDay = (d) => asDateOnly(d)?.toISOString()?.slice(0, 10) ?? null;

// ------------------------- Other helpers -------------------------

function effectiveToggle(occurrenceToggle, shiftDefault) {
  if (typeof occurrenceToggle === "boolean") return occurrenceToggle;
  return !!shiftDefault;
}

function summarizeOccurrenceBasic(occ) {
  if (!occ || !Array.isArray(occ.entries) || occ.entries.length === 0) {
    return {
      date: occ?.date,
      start: null,
      end: null,
      totalHours: 0,
      status: occ?.status || "not-started",
    };
  }
  const starts = occ.entries
    .map((e) => e.start)
    .filter(Boolean)
    .sort();
  const ends = occ.entries
    .map((e) => e.end)
    .filter(Boolean)
    .sort();
  const start = starts[0] || null;
  const end = ends[ends.length - 1] || null;

  const totalHours = occ.entries.reduce((sum, e) => {
    if (typeof e.durationHours === "number") return sum + e.durationHours;
    if (typeof e.durationMin === "number") return sum + e.durationMin / 60;
    return sum;
  }, 0);

  return {
    date: occ.date,
    start,
    end,
    totalHours: Number(totalHours.toFixed(2)),
    status: occ.status || "not-started",
  };
}

function buildOwnerVisibleEntries(occurrence, officerMap, tz) {
  if (!occurrence?.entries?.length) return [];
  return occurrence.entries.map((e) => {
    const officer = officerMap.get(String(e.officer)) || {};
    // e.start/e.end might be "HH:mm" or Date -> normalize to HH:mm in tz
    const startNorm = HHMM_LOOSE.test(e.start)
      ? toHHMM(e.start)
      : hhmmInTZ(e.start, tz);
    const endNorm = HHMM_LOOSE.test(e.end)
      ? toHHMM(e.end)
      : hhmmInTZ(e.end, tz);
    return {
      officerId: String(e.officer),
      officerName: officer.staffName || "Unknown",
      bookOn: startNorm, // will be overridden by activity if available
      bookOff: endNorm, // will be overridden by activity if available
    };
  });
}

// ------------------------- Controller -------------------------

// GET /owner-shifts/owner/reports/shifts?tz=Asia/Karachi
// Returns: sites[] -> { siteId, siteName, siteStatus, shifts[] -> { shiftId, baseDate, shiftStatus, serviceId, occurrences[] } }
exports.getOwnerShiftReport = async (req, res) => {
  try {
    const ownerId = req.user?._id || req.user?.id;
    if (!ownerId) return res.status(401).json({ message: "Unauthorized" });

    // NEW: requested IANA timezone (default UTC)
    const tz = (req.query.tz || "UTC").trim();

    const sites = await Site.find({ siteOwner: ownerId })
      .select({ _id: 1, siteName: 1, status: 1 })
      .lean();

    if (!sites.length) return res.json({ sites: [] });

    const siteIds = sites.map((s) => s._id);
    const siteMap = new Map(sites.map((s) => [String(s._id), s]));

    const shifts = await Shift.find(
      { site: { $in: siteIds } },
      {
        _id: 1,
        site: 1,
        date: 1,
        status: 1,
        occurrences: 1,
        enableCheckCall: 1,
        enablePatrolScan: 1,
        ownerCanViewShiftLog: 1,
        service: 1,
      }
    ).lean();

    if (!shifts.length) return res.json({ sites: [] });

    // preload officer names
    const officerIds = new Set();
    for (const sh of shifts) {
      for (const occ of sh.occurrences || []) {
        for (const e of occ.entries || []) {
          if (e.officer) officerIds.add(String(e.officer));
        }
      }
    }
    const officers = await Officer.find({
      _id: { $in: Array.from(officerIds) },
    })
      .select("_id staffName")
      .lean();
    const officerMap = new Map(officers.map((o) => [String(o._id), o]));

    // prepare groups
    const bySite = new Map(
      sites.map((s) => [
        String(s._id),
        {
          siteId: s._id,
          siteName: s.siteName,
          siteStatus: s.status,
          shifts: [],
        },
      ])
    );

    // Collect (shiftId, occurrenceDate) pairs where logs could be visible
    const needActivities = [];

    // Build per-shift occurrence payloads
    const shiftPayloads = new Map(); // shiftId -> { siteKey, payload }
    for (const sh of shifts) {
      const siteKey = String(sh.site);
      if (!bySite.has(siteKey)) continue;

      const occs = Array.isArray(sh.occurrences) ? sh.occurrences : [];
      const occPayloads = [];

      for (const occ of occs) {
        const basic = summarizeOccurrenceBasic(occ);
        const occurrenceDate = asDateOnly(basic.date);

        // entries shown to owner (planned, TZ formatted)
        const entryList = buildOwnerVisibleEntries(occ, officerMap, tz);

        // compute toggles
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

        // Schedule-level start/end (string or Date) -> "HH:mm" in requested tz
        const startDisplay = HHMM_LOOSE.test(basic.start)
          ? toHHMM(basic.start)
          : hhmmInTZ(basic.start, tz);
        const endDisplay = HHMM_LOOSE.test(basic.end)
          ? toHHMM(basic.end)
          : hhmmInTZ(basic.end, tz);

        const occPayload = {
          occurrenceDate, // Date at UTC midnight; will serialize to ISO
          start: startDisplay, // "HH:mm" in tz
          end: endDisplay, // "HH:mm" in tz
          totalHours: basic.totalHours,
          status: basic.status,
          entries: entryList,
          // logs will be attached later if allowed and completed
        };

        if (basic.status === "completed" && canViewLogs) {
          needActivities.push({
            shiftId: sh._id,
            occurrenceDate,
            canViewCheck,
            canViewPatrol,
            attachTo: occPayload,
          });
        }

        occPayloads.push(occPayload);
      }

      const payload = {
        shiftId: sh._id,
        baseDate: asDateOnly(sh.date),
        shiftStatus: sh.status,
        serviceId: sh.service,
        occurrences: occPayloads,
      };

      shiftPayloads.set(String(sh._id), { siteKey, payload });
    }

    // Fetch & attach logs where allowed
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
      const byKey = new Map();
      for (const a of activities) {
        const k = keyOf(a.shift, a.occurrenceDate);
        if (!byKey.has(k)) byKey.set(k, []);
        byKey.get(k).push(a);
      }

      for (const item of needActivities) {
        const k = keyOf(item.shiftId, item.occurrenceDate);
        const acts = byKey.get(k) || [];

        const logs = {
          checkCallsByOfficer: {},
          patrolScans: [],
          incidentReports: [],
        };

        // For optional UI usage
        const activityByOfficer = {};
        const displayTimes = {}; // officerId -> { bookOn, bookOff } in tz

        for (const act of acts) {
          const officerId = String(act.officer?._id || act.officer);

          // check calls -> UTC ISO
          if (item.canViewCheck && Array.isArray(act.checkCalls)) {
            logs.checkCallsByOfficer[officerId] = (
              logs.checkCallsByOfficer[officerId] || []
            ).concat(
              act.checkCalls.map((c) => ({
                at: isoUTC(c.at),
                note: c.note || "",
              }))
            );
          }

          // incident reports -> createdAt UTC ISO; media normalized to URLs
          if (Array.isArray(act.incidentReports)) {
            for (const ir of act.incidentReports) {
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
                media: Array.isArray(ir.media)
                  ? ir.media
                      .map((m) => (m && m.url ? String(m.url) : null))
                      .filter(Boolean)
                  : [],
                createdAt: isoUTC(ir.createdAt),
              });
            }
          }

          // patrol scans -> scannedAt UTC ISO
          if (item.canViewPatrol && Array.isArray(act.patrolScans)) {
            for (const sc of act.patrolScans) {
              logs.patrolScans.push({
                id: String(sc._id),
                officerId,
                scannedAt: isoUTC(sc.scannedAt),
                checkpointLabel: sc.checkpointLabel || "",
                lat: sc.lat,
                lng: sc.lng,
                isWithinRadius: sc.isWithinRadius,
                deltaMeters: sc.deltaMeters,
              });
            }
          }

          // capture essentials (UTC ISO for datetimes)
          activityByOfficer[officerId] = {
            status: act.status || "not-started",
            plannedStart: HHMM_LOOSE.test(act.plannedStart)
              ? toHHMM(act.plannedStart)
              : null,
            plannedEnd: HHMM_LOOSE.test(act.plannedEnd)
              ? toHHMM(act.plannedEnd)
              : null,
            startedAt: isoUTC(act.startedAt),
            completedAt: isoUTC(act.completedAt),
          };

          // derive HH:mm in requested tz: startedAt/completedAt -> planned -> null
          const derivedOn =
            (act.startedAt ? hhmmInTZ(act.startedAt, tz) : null) ||
            (HHMM_LOOSE.test(act.plannedStart)
              ? toHHMM(act.plannedStart)
              : null);
          const derivedOff =
            (act.completedAt ? hhmmInTZ(act.completedAt, tz) : null) ||
            (HHMM_LOOSE.test(act.plannedEnd) ? toHHMM(act.plannedEnd) : null);

          displayTimes[officerId] = {
            bookOn: derivedOn,
            bookOff: derivedOff,
          };
        }

        const attach = {};
        if (item.canViewCheck && Object.keys(logs.checkCallsByOfficer).length)
          attach.checkCallsByOfficer = logs.checkCallsByOfficer;
        if (item.canViewPatrol && logs.patrolScans.length)
          attach.patrolScans = logs.patrolScans;
        if (logs.incidentReports.length)
          attach.incidentReports = logs.incidentReports;

        if (Object.keys(activityByOfficer).length) {
          attach.activityByOfficer = activityByOfficer;
        }

        // Merge activity-derived times into occurrence entries (HH:mm in tz)
        if (
          Array.isArray(item.attachTo.entries) &&
          item.attachTo.entries.length
        ) {
          item.attachTo.entries = item.attachTo.entries.map((en) => {
            const officerId = String(en.officerId || "");
            const fromActivity = displayTimes[officerId] || {};
            const incomingOn =
              fromActivity.bookOn ||
              (HHMM_LOOSE.test(en.bookOn) ? toHHMM(en.bookOn) : en.bookOn);
            const incomingOff =
              fromActivity.bookOff ||
              (HHMM_LOOSE.test(en.bookOff) ? toHHMM(en.bookOff) : en.bookOff);
            return { ...en, bookOn: incomingOn, bookOff: incomingOff };
          });
        }

        if (Object.keys(attach).length) item.attachTo.logs = attach;
      }
    }

    // Place each shift payload under its site group
    for (const { siteKey, payload } of shiftPayloads.values()) {
      const group = bySite.get(siteKey);
      if (group) group.shifts.push(payload);
    }

    // Final array
    const out = Array.from(bySite.values());
    return res.json({ sites: out });
  } catch (err) {
    console.error("OWNER SHIFT REPORT ERROR:", err);
    return res.status(500).json({ message: "Internal server error." });
  }
};
