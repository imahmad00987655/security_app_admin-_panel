// services/shiftService.js
const mongoose = require("mongoose");
const { DateTime } = require("luxon"); // npm i luxon
const Shift = require("../models/Shift");
const Officer = require("../models/Officer");
const Site = require("../models/Site");
const Service = require("../models/Service");
const IncidentReport = require("../models/IncidentReport");

// Parse "YYYY-MM-DD" + "HH:mm" in a timezone → JS Date (UTC)
function toUTC(dateStr, hhmm, timezone = "Europe/London") {
  if (!hhmm) return null;
  const dt = DateTime.fromISO(`${dateStr}T${hhmm}`, { zone: timezone }).toUTC();
  return dt.isValid ? dt.toJSDate() : null;
}

function sameDate(d1, d2) {
  return d1.toISOString().slice(0, 10) === d2.toISOString().slice(0, 10);
}

// Duplicate (exact match) checker
async function hasDuplicateExact({
  officerId,
  date,
  start,
  end,
  excludeShiftId = null,
}) {
  const dayStart = DateTime.fromISO(date, { zone: "UTC" })
    .startOf("day")
    .toJSDate();
  const dayEnd = DateTime.fromISO(date, { zone: "UTC" })
    .endOf("day")
    .toJSDate();

  const q = {
    _id: excludeShiftId ? { $ne: excludeShiftId } : { $exists: true },
    "occurrences.date": { $gte: dayStart, $lte: dayEnd },
    "occurrences.entries": {
      $elemMatch: {
        officer: new mongoose.Types.ObjectId(officerId),
        start,
        end,
      },
    },
  };
  return !!(await Shift.exists(q));
}

// Overlap checker (OPTIONAL: enable if you want to block overlapping times too)

async function hasOverlap({
  officerId,
  startAtUTC,
  endAtUTC,
  excludeShiftId = null,
}) {
  const q = {
    _id: excludeShiftId ? { $ne: excludeShiftId } : { $exists: true },
    "occurrences.entries.officer": new mongoose.Types.ObjectId(officerId),
    // Grab candidate docs by broad date window, then verify overlap in Node
    "occurrences.entries.startAtUTC": { $lte: endAtUTC },
    "occurrences.entries.endAtUTC": { $gte: startAtUTC },
  };
  const candidate = await Shift.find(q).lean();
  return candidate.some((doc) =>
    (doc.occurrences || []).some((occ) =>
      (occ.entries || []).some(
        (e) =>
          String(e.officer) === String(officerId) &&
          e.startAtUTC &&
          e.endAtUTC &&
          e.startAtUTC < endAtUTC &&
          e.endAtUTC > startAtUTC
      )
    )
  );
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000; // m
  const toRad = (v) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1),
    dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Build Shift doc from payload (resolves refs & snapshots) */
async function buildShiftDoc(payload, { createdBy }) {
  const {
    siteName,
    serviceType,
    date,
    officers,
    pattern,
    occurrences,
    serviceCost,
    serviceDescription,
    id,
  } = payload;

  const site = await Site.findOne({ siteName }).lean();
  if (!site) throw new Error("Site not found");

  const service = await Service.findOne({ serviceName: serviceType }).lean();
  if (!service) throw new Error("Service not found");

  // Prepare officer template mapping
  const officerMap = {};
  if (Array.isArray(officers)) {
    const names = officers.map((o) => o.officerName).filter(Boolean);
    const officerDocs = await Officer.find({
      staffName: { $in: names },
    }).lean();
    officerDocs.forEach((o) => (officerMap[o.staffName] = o));
  }

  const timezone = "Europe/London"; // or inject from site/tenant/settings
  const occs = (occurrences || []).map((occ) => {
    const d = DateTime.fromISO(occ.date, { zone: "UTC" })
      .startOf("day")
      .toJSDate();
    const entries = (occ.entries || []).map((en) => {
      const offDoc = officerMap[en.officerName];
      const startAtUTC = toUTC(occ.date, en.start, timezone);
      let endAtUTC = toUTC(occ.date, en.end, timezone);
      let overnight = false;
      if (startAtUTC && endAtUTC && endAtUTC <= startAtUTC) {
        // crosses midnight
        endAtUTC = DateTime.fromJSDate(endAtUTC, { zone: "utc" })
          .plus({ days: 1 })
          .toJSDate();
        overnight = true;
      }
      const durationMinutes =
        startAtUTC && endAtUTC
          ? Math.max(0, Math.round((endAtUTC - startAtUTC) / 60000))
          : null;

      return {
        officer: offDoc?._id,
        officerName: en.officerName,
        start: en.start,
        end: en.end,
        overnight,
        startAtUTC,
        endAtUTC,
        durationMinutes,
        cost: 0, // you can compute from rate * duration here
        status: "not_started",
        checkCalls: [],
        patrolScans: [],
        incidentReports: [],
      };
    });
    return { date: d, entries };
  });

  return {
    externalId: id,
    site: site._id,
    service: service._id,
    siteSnapshot: {
      siteName: site.siteName,
      address: site.address,
      city: site.city,
      postalCode: site.postalCode,
      siteType: site.siteType,
      latitude: site.latitude,
      longitude: site.longitude,
      qrCode: site.qrCode,
    },
    serviceSnapshot: {
      serviceName: service.serviceName,
      description: service.description,
      serviceType: service.serviceType,
      frequency: service.frequency,
      cost: service.cost,
    },
    title: `${site.siteName} - ${service.serviceName}`,
    pattern,
    occurrences: occs,
    officerTemplates: (officers || []).map((o) => ({
      officer: officerMap[o.officerName]?._id,
      officerName: o.officerName,
      startTime: o.startTime || null,
      endTime: o.endTime || null,
      durationMinutes: o.duration || null,
      cost: o.cost || 0,
    })),
    totals: { totalCost: 0 },
    serviceCost: serviceCost ?? 0,
    serviceDescription: serviceDescription || "",
    timezone,
    status: "scheduled",
    createdBy,
  };
}

module.exports = {
  toUTC,
  sameDate,
  hasDuplicateExact,
  hasOverlap,
  haversineMeters,
  buildShiftDoc,
};
