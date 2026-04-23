// controllers/shiftController.js
const mongoose = require("mongoose");
const Shift = require("../models/Shift");
const Site = require("../models/Site");
const Service = require("../models/Service");
const Officer = require("../models/Officer");
const sendEmail = require("../utils/sendMail");

const asObjectId = (id) => new mongoose.Types.ObjectId(id);

/** Normalize "YYYY-MM-DD" (or Date) to Date at UTC midnight */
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

function pruneUndefinedDeep(obj) {
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (v && typeof v === "object" && !Array.isArray(v))
        pruneUndefinedDeep(v);
      if (v === undefined) delete obj[k];
    }
  }
  return obj;
}

/** "HH:mm" -> minutes since 00:00 */
function hhmmToMin(hhmm) {
  const [h, m] = String(hhmm).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** interval overlap: [aStart,aEnd) vs [bStart,bEnd) */
function intervalsOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

function iso(d) {
  return asDateOnly(d)?.toISOString()?.slice(0, 10);
}

function groupOccurrencesByOfficer(occurrences = []) {
  const byOfficer = new Map(); // Map<officerId, Array<{date,start,end}>>
  for (const o of occurrences) {
    const date = iso(o.date);
    for (const e of o.entries || []) {
      const id = String(e.officer);
      if (!byOfficer.has(id)) byOfficer.set(id, []);
      byOfficer.get(id).push({ date, start: e.start, end: e.end });
    }
  }
  for (const arr of byOfficer.values()) {
    arr.sort((a, b) =>
      a.date === b.date
        ? a.start.localeCompare(b.start)
        : a.date.localeCompare(b.date)
    );
  }
  return byOfficer;
}

async function fetchOfficerContacts(officerIds = []) {
  if (!officerIds.length) return {};
  const rows = await Officer.find({ _id: { $in: officerIds.map(asObjectId) } })
    .select("_id staffName email")
    .lean();
  return Object.fromEntries(rows.map((r) => [String(r._id), r]));
}

function renderShiftEmailHtml({
  officerName,
  siteName,
  serviceName,
  dateRange,
  assignments,
}) {
  const rows = assignments
    .map(
      (a) => `<tr><td>${a.date}</td><td>${a.start}</td><td>${a.end}</td></tr>`
    )
    .join("");

  return `
  <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111">
    <h2 style="margin:0 0 8px">Falcon FM — Shift Assignment</h2>
    <p>Dear ${officerName},</p>
    <p>You have been assigned a shift for the following site and service:</p>
    <ul>
      <li><b>Site:</b> ${siteName || "-"}</li>
      <li><b>Service:</b> ${serviceName || "-"}</li>
      <li><b>Date Range:</b> ${dateRange}</li>
    </ul>
    <p><b>Your schedule:</b></p>
    <table cellpadding="6" cellspacing="0" style="border-collapse:collapse;border:1px solid #ddd">
      <thead>
        <tr style="background:#f5f5f5">
          <th align="left">Date</th>
          <th align="left">Start</th>
          <th align="left">End</th>
        </tr>
      </thead>
      <tbody>
        ${rows || `<tr><td colspan="3">No entries</td></tr>`}
      </tbody>
    </table>
    <p style="margin-top:12px">For more details, please check your Falcon FM mobile app.</p>
    <p style="margin-top:16px">Regards,<br/>Falcon FM Team</p>
  </div>
  `;
}

function dateRangeFromPattern(pattern = {}) {
  const start = pattern.startDate ? iso(pattern.startDate) : "-";
  const end = pattern.endDate ? iso(pattern.endDate) : "-";
  return `${start} → ${end}`;
}

/** return Set of officerIds whose assignment changed (added/removed/time changed) */
function diffOfficerAssignments(oldOcc = [], newOcc = []) {
  const keySet = (occ) =>
    new Set(
      occ.flatMap((o) =>
        (o.entries || []).map(
          (e) => `${String(e.officer)}|${iso(o.date)}|${e.start}|${e.end}`
        )
      )
    );

  const before = keySet(oldOcc);
  const after = keySet(newOcc);

  const changed = new Set();
  for (const k of after) if (!before.has(k)) changed.add(k.split("|")[0]);
  for (const k of before) if (!after.has(k)) changed.add(k.split("|")[0]);
  return changed;
}

async function notifyAssignedOfficers(populatedShift, onlyOfficerIds = null) {
  const byOfficer = groupOccurrencesByOfficer(populatedShift.occurrences);
  const targetIds = onlyOfficerIds
    ? [...byOfficer.keys()].filter((id) => onlyOfficerIds.has(id))
    : [...byOfficer.keys()];

  if (!targetIds.length) return;

  const contacts = await fetchOfficerContacts(targetIds);
  const siteName = populatedShift.site?.siteName || "";
  const serviceName = populatedShift.service?.serviceName || "";
  const dateRange = dateRangeFromPattern(populatedShift.pattern);

  for (const officerId of targetIds) {
    const c = contacts[officerId];
    if (!c?.email) continue;
    const html = renderShiftEmailHtml({
      officerName: c.staffName || "Officer",
      siteName,
      serviceName,
      dateRange,
      assignments: byOfficer.get(officerId) || [],
    });
    await sendEmail(c.email, `Shift assignment — ${siteName}`, html);
  }
}

/**
 * Build a normalized Shift doc input from frontend body:
 *  - siteId -> site (ObjectId)
 *  - serviceId -> service (ObjectId)
 *  - officers[].officerId -> officers[].officer (ObjectId)
 *  - occurrences[].entries[].officerId -> entries[].officer (ObjectId)
 *  - dates normalized to Date-only
 *  - entry cost uses `dayCostOfficer`
 */
function buildShiftDocFromBody(body) {
  const {
    id: clientId,
    siteId,
    serviceId,
    date,
    officers = [],
    pattern = {},
    occurrences = [],
    totalCost = 0,
    serviceCost = 0,
    serviceDescription = "",
    status, // root status (optional)

    // NEW toggles
    enableCheckCall,
    enablePatrolScan,
    ownerCanViewShiftLog,
  } = body || {};

  return {
    clientId,
    site: siteId ? asObjectId(siteId) : undefined,
    service: serviceId ? asObjectId(serviceId) : undefined,
    date: asDateOnly(date),

    officers: officers.map((o) => ({
      officer: asObjectId(o.officerId),
      duration: Number(o.duration || 0),
      cost: Number(o.cost || 0),
    })),

    pattern: {
      frequency: pattern.frequency,
      startDate: asDateOnly(pattern.startDate),
      endDate: asDateOnly(pattern.endDate),
      weeklyByDays: pattern.weeklyByDays || [],
      monthlyMode: pattern.monthlyMode,
      byDates: pattern.byDates || [],
      byOrdinal: pattern.byOrdinal || undefined,
      exclusions: (pattern.exclusions || []).map(asDateOnly),
      assignmentMode: pattern.assignmentMode,
      defaultStart: pattern.defaultStart,
      defaultEnd: pattern.defaultEnd,
      applyDefaultsToAll: !!pattern.applyDefaultsToAll,
    },

    // persist per-day status & per-entry officer cost
    occurrences: (occurrences || []).map((o) => ({
      date: asDateOnly(o.date),
      status: ["not-started", "in-progress", "completed"].includes(o.status)
        ? o.status
        : "not-started",

      // NEW: per-occurrence toggles (let Mongoose pre-validate hook inherit when undefined)
      enableCheckCall:
        typeof o.enableCheckCall === "boolean" ? o.enableCheckCall : undefined,
      enablePatrolScan:
        typeof o.enablePatrolScan === "boolean"
          ? o.enablePatrolScan
          : undefined,
      ownerCanViewShiftLog:
        typeof o.ownerCanViewShiftLog === "boolean"
          ? o.ownerCanViewShiftLog
          : undefined,

      entries: (o.entries || []).map((e) => ({
        officer: asObjectId(e.officerId),
        start: e.start,
        end: e.end,
        durationMin: Number(e.durationMin || 0),
        durationHours: Number(e.durationHours || 0),
        dayCostOfficer: Number(
          typeof e.dayCostOfficer !== "undefined"
            ? e.dayCostOfficer
            : e.dayCost || 0
        ),
      })),
    })),

    totalCost: Number(totalCost || 0), // officer total
    serviceCost: Number(serviceCost || 0), // site-side charge total
    serviceDescription: serviceDescription || "",

    status: ["scheduled", "in-progress", "completed"].includes(status)
      ? status
      : undefined,

    // toggles (default true if undefined)
    enableCheckCall:
      typeof enableCheckCall === "boolean" ? enableCheckCall : undefined,
    enablePatrolScan:
      typeof enablePatrolScan === "boolean" ? enablePatrolScan : undefined,
    ownerCanViewShiftLog:
      typeof ownerCanViewShiftLog === "boolean"
        ? ownerCanViewShiftLog
        : undefined,
  };
}

/**
 * Check overlaps against existing shifts.
 * Incoming: occurrences[] with {date, entries[{officer, start, end}]}
 * Overlap rule: same officer + same date + time windows intersect.
 */
async function findConflicts(incomingOccurrences, excludeShiftId = null) {
  const conflicts = [];

  // collect dates and officer ids from incoming
  const dates = [];
  const officerIds = new Set();
  for (const o of incomingOccurrences || []) {
    if (!o?.date) continue;
    dates.push(asDateOnly(o.date));
    for (const e of o.entries || []) {
      if (e?.officer) officerIds.add(String(e.officer));
    }
  }
  if (!dates.length || officerIds.size === 0) return conflicts;

  // prefetch officer names
  const officers = await Officer.find({
    _id: { $in: [...officerIds].map(asObjectId) },
  })
    .select("_id staffName")
    .lean();
  const officerNameById = Object.fromEntries(
    officers.map((o) => [String(o._id), o.staffName || ""])
  );

  // rough prefilter by date + officer
  const q = {
    "occurrences.date": { $in: dates },
    "occurrences.entries.officer": { $in: [...officerIds].map(asObjectId) },
  };
  if (excludeShiftId) q._id = { $ne: asObjectId(excludeShiftId) };

  const candidates = await Shift.find(q).lean();

  // precise check in memory
  for (const newOcc of incomingOccurrences) {
    const newDate = asDateOnly(newOcc.date);
    for (const newEntry of newOcc.entries || []) {
      const newOfficerId = String(newEntry.officer);
      const newStart = hhmmToMin(newEntry.start);
      const newEnd = hhmmToMin(newEntry.end);

      for (const cand of candidates) {
        const candOcc = (cand.occurrences || []).find(
          (co) => asDateOnly(co.date).getTime() === newDate.getTime()
        );
        if (!candOcc) continue;

        for (const candEntry of candOcc.entries || []) {
          if (String(candEntry.officer) !== newOfficerId) continue;
          const cStart = hhmmToMin(candEntry.start);
          const cEnd = hhmmToMin(candEntry.end);

          if (intervalsOverlap(newStart, newEnd, cStart, cEnd)) {
            const officerName = officerNameById[newOfficerId] || newOfficerId;
            conflicts.push({
              date: newDate.toISOString().slice(0, 10),
              officerId: newOfficerId,
              officerName,
              conflictWithShiftId: String(cand._id),
              existing: { start: candEntry.start, end: candEntry.end },
              incoming: { start: newEntry.start, end: newEntry.end },
            });
          }
        }
      }
    }
  }

  return conflicts;
}

/** GET /api/shifts */
exports.getAllShifts = async (req, res) => {
  try {
    const items = await Shift.find({})
      .populate({ path: "site", select: "siteName city address siteType" })
      .populate({
        path: "service",
        select: "serviceName serviceType cost description",
      })
      .populate({ path: "officers.officer", select: "staffName" })
      .populate({ path: "occurrences.entries.officer", select: "staffName" })
      .sort({ createdAt: -1 })
      .lean();

    const out = items.map((s) => ({
      id: String(s._id),
      clientId: s.clientId,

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
        cost: s.service?.cost,
        description: s.service?.description,
      },

      date: s.date?.toISOString()?.slice(0, 10),

      officers: (s.officers || []).map((o) => ({
        officerId: String(o.officer?._id || o.officer),
        officerName: o.officer?.staffName,
        duration: o.duration,
        cost: o.cost,
      })),

      pattern: {
        ...s.pattern,
        startDate: s.pattern?.startDate?.toISOString()?.slice(0, 10),
        endDate: s.pattern?.endDate?.toISOString()?.slice(0, 10),
        exclusions: (s.pattern?.exclusions || []).map((d) =>
          d?.toISOString()?.slice(0, 10)
        ),
      },

      occurrences: (s.occurrences || []).map((o) => {
        const occEnableCheck =
          typeof o.enableCheckCall === "boolean"
            ? o.enableCheckCall
            : undefined;
        const occEnablePatrol =
          typeof o.enablePatrolScan === "boolean"
            ? o.enablePatrolScan
            : undefined;
        const occOwner =
          typeof o.ownerCanViewShiftLog === "boolean"
            ? o.ownerCanViewShiftLog
            : undefined;

        const effectiveEnableCheckCall =
          typeof occEnableCheck === "boolean"
            ? occEnableCheck
            : !!s.enableCheckCall;
        const effectiveEnablePatrolScan =
          typeof occEnablePatrol === "boolean"
            ? occEnablePatrol
            : !!s.enablePatrolScan;
        const effectiveOwnerCanViewShiftLog =
          typeof occOwner === "boolean" ? occOwner : !!s.ownerCanViewShiftLog;

        return {
          date: o.date?.toISOString()?.slice(0, 10),
          status: o.status || "not-started",

          // NEW: expose raw + effective
          enableCheckCall: occEnableCheck, // raw (can be undefined)
          enablePatrolScan: occEnablePatrol, // raw (can be undefined)
          ownerCanViewShiftLog: occOwner,
          effectiveEnableCheckCall, // always boolean
          effectiveEnablePatrolScan, // always boolean
          effectiveOwnerCanViewShiftLog,

          entries: (o.entries || []).map((e) => ({
            officerId: String(e.officer?._id || e.officer),
            officerName: e.officer?.staffName,
            start: e.start,
            end: e.end,
            durationMin: e.durationMin,
            durationHours: e.durationHours,
            dayCostOfficer: e.dayCostOfficer,
          })),
        };
      }),

      totalCost: s.totalCost || 0, // officer total
      serviceCost: s.serviceCost || 0, // site-side total
      serviceDescription: s.serviceDescription || "",
      status: s.status || "scheduled",

      enableCheckCall:
        typeof s.enableCheckCall === "boolean" ? s.enableCheckCall : true,
      enablePatrolScan:
        typeof s.enablePatrolScan === "boolean" ? s.enablePatrolScan : true,
      ownerCanViewShiftLog:
        typeof s.ownerCanViewShiftLog === "boolean"
          ? s.ownerCanViewShiftLog
          : true,
    }));

    res.json(out);
  } catch (err) {
    console.error("[getAllShifts] error:", err);
    res.status(500).json({ message: "Failed to fetch shifts" });
  }
};

/** GET /api/shifts/:id */
exports.getShiftById = async (req, res) => {
  try {
    const s = await Shift.findById(req.params.id)
      .populate({ path: "site", select: "siteName city address siteType" })
      .populate({
        path: "service",
        select: "serviceName serviceType cost description",
      })
      .populate({ path: "officers.officer", select: "staffName" })
      .populate({ path: "occurrences.entries.officer", select: "staffName" })
      .lean();

    if (!s) return res.status(404).json({ message: "Shift not found" });

    const out = {
      id: String(s._id),
      clientId: s.clientId,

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
        cost: s.service?.cost,
        description: s.service?.description,
      },

      date: s.date?.toISOString()?.slice(0, 10),

      officers: (s.officers || []).map((o) => ({
        officerId: String(o.officer?._id || o.officer),
        officerName: o.officer?.staffName,
        duration: o.duration,
        cost: o.cost,
      })),

      pattern: {
        ...s.pattern,
        startDate: s.pattern?.startDate?.toISOString()?.slice(0, 10),
        endDate: s.pattern?.endDate?.toISOString()?.slice(0, 10),
        exclusions: (s.pattern?.exclusions || []).map((d) =>
          d?.toISOString()?.slice(0, 10)
        ),
      },

      occurrences: (s.occurrences || []).map((o) => {
        const occEnableCheck =
          typeof o.enableCheckCall === "boolean"
            ? o.enableCheckCall
            : undefined;
        const occEnablePatrol =
          typeof o.enablePatrolScan === "boolean"
            ? o.enablePatrolScan
            : undefined;
        const occOwner =
          typeof o.ownerCanViewShiftLog === "boolean"
            ? o.ownerCanViewShiftLog
            : undefined;

        const effectiveEnableCheckCall =
          typeof occEnableCheck === "boolean"
            ? occEnableCheck
            : !!s.enableCheckCall;
        const effectiveEnablePatrolScan =
          typeof occEnablePatrol === "boolean"
            ? occEnablePatrol
            : !!s.enablePatrolScan;
        const effectiveOwnerCanViewShiftLog =
          typeof occOwner === "boolean" ? occOwner : !!s.ownerCanViewShiftLog;

        return {
          date: o.date?.toISOString()?.slice(0, 10),
          status: o.status || "not-started",

          // NEW: expose raw + effective
          enableCheckCall: occEnableCheck, // raw (can be undefined)
          enablePatrolScan: occEnablePatrol, // raw (can be undefined)
          ownerCanViewShiftLog: occOwner,
          effectiveEnableCheckCall, // always boolean
          effectiveEnablePatrolScan, // always boolean
          effectiveOwnerCanViewShiftLog,

          entries: (o.entries || []).map((e) => ({
            officerId: String(e.officer?._id || e.officer),
            officerName: e.officer?.staffName,
            start: e.start,
            end: e.end,
            durationMin: e.durationMin,
            durationHours: e.durationHours,
            dayCostOfficer: e.dayCostOfficer,
          })),
        };
      }),

      totalCost: s.totalCost || 0,
      serviceCost: s.serviceCost || 0,
      serviceDescription: s.serviceDescription || "",
      status: s.status || "scheduled",

      enableCheckCall:
        typeof s.enableCheckCall === "boolean" ? s.enableCheckCall : true,
      enablePatrolScan:
        typeof s.enablePatrolScan === "boolean" ? s.enablePatrolScan : true,
      ownerCanViewShiftLog:
        typeof s.ownerCanViewShiftLog === "boolean"
          ? s.ownerCanViewShiftLog
          : true,
    };

    res.json(out);
  } catch (err) {
    console.error("[getShiftById] error:", err);
    res.status(500).json({ message: "Failed to fetch shift" });
  }
};

/** POST /api/shifts  (Create) */
exports.createShift = async (req, res) => {
  try {
    // validate foreign keys
    if (!(await Site.exists({ _id: req.body.siteId }))) {
      return res.status(400).json({ message: "Invalid siteId" });
    }
    if (!(await Service.exists({ _id: req.body.serviceId }))) {
      return res.status(400).json({ message: "Invalid serviceId" });
    }

    // validate officers (both summaries and entries)
    const officerIds = new Set([
      ...(req.body.officers || []).map((o) => o.officerId),
      ...((req.body.occurrences || []).flatMap((o) =>
        (o.entries || []).map((e) => e.officerId)
      ) || []),
    ]);
    if (officerIds.size > 0) {
      const count = await Officer.countDocuments({
        _id: { $in: [...officerIds] },
      });
      if (count !== officerIds.size) {
        return res
          .status(400)
          .json({ message: "One or more officerId(s) are invalid" });
      }
    }

    // normalize incoming body to Shift doc shape (remove undefined to keep model defaults)
    const doc = pruneUndefinedDeep(buildShiftDocFromBody(req.body));

    // conflict check
    const conflicts = await findConflicts(doc.occurrences);
    if (conflicts.length) {
      return res.status(409).json({
        message: "Schedule conflicts detected",
        conflicts,
      });
    }

    // create
    const saved = await Shift.create(doc);

    // populate context and notify ALL assigned officers for this new shift
    const populated = await Shift.findById(saved._id)
      .populate({ path: "site", select: "siteName address city" })
      .populate({ path: "service", select: "serviceName serviceType" })
      .lean();

    await notifyAssignedOfficers(populated);

    res.status(201).json(saved);
  } catch (err) {
    console.error("[createShift] error:", err);
    res.status(500).json({ message: "Failed to create shift" });
  }
};

/** PUT /api/shifts/:id  (Update) */
exports.updateShift = async (req, res) => {
  try {
    const shiftId = req.params.id;
    const existing = await Shift.findById(shiftId);
    if (!existing) {
      return res.status(404).json({ message: "Shift not found" });
    }

    // keep a lean snapshot of 'before' occurrences for diffing later
    const beforeLean = await Shift.findById(shiftId)
      .select("occurrences")
      .lean();

    // optional FK validation if provided
    if (req.body.siteId && !(await Site.exists({ _id: req.body.siteId }))) {
      return res.status(400).json({ message: "Invalid siteId" });
    }
    if (
      req.body.serviceId &&
      !(await Service.exists({ _id: req.body.serviceId }))
    ) {
      return res.status(400).json({ message: "Invalid serviceId" });
    }

    // validate officers if provided
    const officerIds = new Set([
      ...(req.body.officers || []).map((o) => o.officerId),
      ...((req.body.occurrences || []).flatMap((o) =>
        (o.entries || []).map((e) => e.officerId)
      ) || []),
    ]);
    if (officerIds.size > 0) {
      const count = await Officer.countDocuments({
        _id: { $in: [...officerIds] },
      });
      if (count !== officerIds.size) {
        return res
          .status(400)
          .json({ message: "One or more officerId(s) are invalid" });
      }
    }

    // merge via builder; keep original clientId if not supplied from FE
    const doc = pruneUndefinedDeep(
      buildShiftDocFromBody({
        ...existing.toObject(),
        ...req.body,
        id: req.body.id || existing.clientId,
      })
    );

    // conflict check (exclude this shift)
    const conflicts = await findConflicts(doc.occurrences, shiftId);
    if (conflicts.length) {
      return res.status(409).json({
        message: "Schedule conflicts detected",
        conflicts,
      });
    }

    // compute which officers' assignments changed
    const changedOfficerIds = diffOfficerAssignments(
      beforeLean?.occurrences || [],
      doc.occurrences || []
    );

    // save
    existing.set(doc);
    const saved = await existing.save();

    // notify only changed officers (if any)
    if (changedOfficerIds.size > 0) {
      const populated = await Shift.findById(saved._id)
        .populate({ path: "site", select: "siteName address city" })
        .populate({ path: "service", select: "serviceName serviceType" })
        .lean();

      await notifyAssignedOfficers(populated, changedOfficerIds);
    }

    res.json(saved);
  } catch (err) {
    console.error("[updateShift] error:", err);
    res.status(500).json({ message: "Failed to update shift" });
  }
};

/** DELETE /api/shifts/:id */
exports.deleteShift = async (req, res) => {
  try {
    const shift = await Shift.findByIdAndDelete(req.params.id);
    if (!shift) return res.status(404).json({ message: "Shift not found" });
    res.json({ message: "Shift deleted" });
  } catch (err) {
    console.error("[deleteShift] error:", err);
    res.status(500).json({ message: "Failed to delete shift" });
  }
};
