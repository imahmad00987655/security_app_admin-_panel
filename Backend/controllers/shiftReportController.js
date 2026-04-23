// controllers/shiftReportController.js
const mongoose = require("mongoose");
const Shift = require("../models/Shift");
const OfficerShiftActivity = require("../models/OfficerShiftActivity");
const ScanHistory = require("../models/ScanHistory");
const IncidentReport = require("../models/IncidentReport");

// ------------------------- helpers -------------------------

const asObjectId = (id) => new mongoose.Types.ObjectId(id);

/** Normalize Date or "YYYY-MM-DD" to a Date at UTC midnight */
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

/** UTC-only ISO string (or null) */
function isoUTC(d) {
  return d ? new Date(d).toISOString() : null;
}

/** Format "HH:mm" in a requested IANA time zone; fallback to UTC if invalid */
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
    return fmt.format(x);
  } catch {
    // invalid tz → fallback to UTC
    const H = String(x.getUTCHours()).padStart(2, "0");
    const M = String(x.getUTCMinutes()).padStart(2, "0");
    return `${H}:${M}`;
  }
}

// ------------------------- controller -------------------------

/**
 * GET /owner-shifts/owner/reports/shifts?from=YYYY-MM-DD&to=YYYY-MM-DD&tz=Asia/Karachi
 * GET /owner-shifts/owner/sites/:id/shifts?... (this file handles the "daily report" shape below)
 *
 * This controller builds a per-day report for a single shift:
 * - planned windows per day (bookOn/bookOff) formatted in requested tz
 * - activities (check calls, scans, incidents) with UTC ISO timestamps
 */
exports.getShiftDailyReport = async (req, res) => {
  try {
    const shiftId = req.params.id;
    const fromQ = req.query.from ? asDateOnly(req.query.from) : null;
    const toQ = req.query.to ? asDateOnly(req.query.to) : null;
    const tz = (req.query.tz || "UTC").trim();

    // 1) Load shift with site/service and occurrences (planned windows)
    const s = await Shift.findById(shiftId)
      .populate({ path: "site", select: "siteName city address siteType" })
      .populate({ path: "service", select: "serviceName serviceType" })
      .populate({ path: "occurrences.entries.officer", select: "staffName" })
      .lean();

    if (!s) {
      return res.status(404).json({ message: "Shift not found" });
    }

    // Build allowed date set from occurrences (+ optional range filter)
    let dates = (s.occurrences || [])
      .map((o) => asDateOnly(o.date))
      .filter(Boolean);
    if (fromQ || toQ) {
      dates = dates.filter((d) => {
        if (fromQ && d < fromQ) return false;
        if (toQ && d > toQ) return false;
        return true;
      });
    }
    const dateStrs = dates.map(isoDay).filter(Boolean);
    const dateSet = new Set(dateStrs);

    // 2) Planned windows per day (from Shift.occurrences)
    const plannedByDate = {};
    for (const o of s.occurrences || []) {
      const dISO = isoDay(o.date);
      if (!dISO || !dateSet.has(dISO)) continue;

      plannedByDate[dISO] = (o.entries || []).map((e) => {
        const start = e.start; // may be Date or "HH:mm"
        const end = e.end;
        const bookOn = typeof start === "string" ? start : hhmmInTZ(start, tz);
        const bookOff = typeof end === "string" ? end : hhmmInTZ(end, tz);

        return {
          officerId: String(e.officer?._id || e.officer || ""),
          officerName: e.officer?.staffName || "",
          bookOn, // "HH:mm" in requested tz
          bookOff, // "HH:mm" in requested tz
        };
      });
    }

    // 3) Fetch OfficerShiftActivity for this shift + allowed days
    const activities = await OfficerShiftActivity.find({
      shift: asObjectId(shiftId),
      occurrenceDate: { $in: dates },
    })
      .populate({ path: "officer", select: "staffName" })
      .populate({
        path: "incidentReports",
        select:
          "title notes location securityLevel actionTaken media createdAt",
      })
      .populate({
        path: "patrolScans",
        select: "scannedAt checkpointLabel isWithinRadius deltaMeters lat lng",
      })
      .lean();

    // 4) Also pick up scans not linked via patrolScans[] yet (to be merged)
    const extraScans = await ScanHistory.find({
      shift: asObjectId(shiftId),
      occurrenceDate: { $in: dates },
    })
      .select(
        "officer occurrenceDate scannedAt checkpointLabel isWithinRadius deltaMeters lat lng"
      )
      .lean();

    // Group extra scans for quick merge
    const extraScanKey = (r) =>
      `${String(r.officer)}|${isoDay(r.occurrenceDate)}`;
    const extraScansByKey = new Map();
    for (const r of extraScans) {
      const k = extraScanKey(r);
      if (!extraScansByKey.has(k)) extraScansByKey.set(k, []);
      extraScansByKey.get(k).push(r);
    }

    // 5) Shape response by day
    const daysMap = new Map(); // dateISO -> { date, planned, activities[], totals }
    const ensureDay = (dateISO) => {
      if (!daysMap.has(dateISO)) {
        daysMap.set(dateISO, {
          date: dateISO,
          planned: plannedByDate[dateISO] || [],
          activities: [],
          totals: { checkCalls: 0, patrolScans: 0, incidents: 0 },
        });
      }
      return daysMap.get(dateISO);
    };

    for (const a of activities) {
      const dateISO = isoDay(a.occurrenceDate);
      if (!dateISO) continue;
      const day = ensureDay(dateISO);

      // Populated scans (convert to UTC ISO)
      const patrolFromPopulate =
        (a.patrolScans || []).map((p) => ({
          id: String(p._id),
          scannedAt: isoUTC(p.scannedAt), // UTC ISO
          checkpointLabel: p.checkpointLabel,
          isWithinRadius: p.isWithinRadius,
          deltaMeters: p.deltaMeters,
          lat: p.lat,
          lng: p.lng,
        })) || [];

      // Merge extra scans (not linked yet), de-dup by _id
      const k = `${String(a.officer?._id || a.officer)}|${dateISO}`;
      const existingIds = new Set(patrolFromPopulate.map((p) => p.id));
      const patrolExtras =
        (extraScansByKey.get(k) || [])
          .filter((p) => !existingIds.has(String(p._id)))
          .map((p) => ({
            id: String(p._id),
            scannedAt: isoUTC(p.scannedAt), // ensure UTC ISO here too
            checkpointLabel: p.checkpointLabel,
            isWithinRadius: p.isWithinRadius,
            deltaMeters: p.deltaMeters,
            lat: p.lat,
            lng: p.lng,
          })) || [];

      // Final unique list
      const patrolScansMap = new Map();
      for (const p of [...patrolFromPopulate, ...patrolExtras]) {
        patrolScansMap.set(p.id, p);
      }
      const patrolScans = Array.from(patrolScansMap.values());

      // Incidents (createdAt → UTC ISO)
      const incidentReports =
        (a.incidentReports || []).map((ir) => ({
          id: String(ir._id),
          title: ir.title,
          notes: ir.notes,
          location: ir.location,
          securityLevel: ir.securityLevel,
          actionTaken: Array.isArray(ir.actionTaken) ? ir.actionTaken : [],
          createdAt: isoUTC(ir.createdAt),
          media: (ir.media || []).map((m) => ({
            url: m.url,
            contentType: m.contentType,
            size: m.size,
            originalName: m.originalName,
          })),
        })) || [];

      // Check calls (at → UTC ISO)
      const checkCalls = (a.checkCalls || []).map((c) => ({
        at: isoUTC(c.at),
        note: c.note || "",
      }));

      day.activities.push({
        officerId: String(a.officer?._id || a.officer || ""),
        officerName: a.officer?.staffName || "",
        status: a.status,
        startedAt: isoUTC(a.startedAt), // make these UTC ISO as well
        completedAt: isoUTC(a.completedAt),
        checkCalls,
        patrolScans,
        incidentReports,
      });

      day.totals.checkCalls += checkCalls.length;
      day.totals.patrolScans += patrolScans.length;
      day.totals.incidents += incidentReports.length;
    }

    // Ensure days with only "planned" (no activities yet) still appear
    for (const dISO of Object.keys(plannedByDate)) {
      ensureDay(dISO);
    }

    // Sort by date ascending
    const days = Array.from(daysMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    // 6) Response
    res.json({
      shift: {
        id: String(s._id),
        site: {
          siteId: String(s.site?._id || s.site),
          siteName: s.site?.siteName,
          city: s.site?.city,
          address: s.site?.address,
          siteType: s.site?.siteType,
        },
        service: {
          serviceId: String(s.service?._id || s.service),
          serviceName: s.service?.serviceName,
          serviceType: s.service?.serviceType,
        },
      },
      days,
    });
  } catch (err) {
    console.error("[getShiftDailyReport] error:", err);
    res.status(500).json({ message: "Failed to build shift report" });
  }
};
