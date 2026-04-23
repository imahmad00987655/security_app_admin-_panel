// controllers/siteController.js
const Site = require("../models/Site");
const logActivity = require("../utils/logActivity");

/** Coerce number safely */
const toNum = (v, fallback = undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** Normalize/whitelist the incoming payload to match schema */
function normalizeSitePayload(body) {
  const cleaned = {
    siteOwner: body.siteOwner || body.ownerId, // frontend sends ownerId in UI; payload uses siteOwner
    siteName: (body.siteName || "").trim(),
    address: (body.address || "").trim(),
    city: (body.city || "").trim(),
    postalCode: (body.postalCode || "").trim(),
    siteType: body.siteType,
    status: body.status || undefined,
    latitude: toNum(body.latitude, undefined),
    longitude: toNum(body.longitude, undefined),
  };

  // serviceRates: array of { serviceKey, label, currency, rate }
  const serviceRates = Array.isArray(body.serviceRates)
    ? body.serviceRates
    : [];
  cleaned.serviceRates = serviceRates
    .map((s) => ({
      serviceKey: (s.serviceKey || "").trim(),
      label: (s.label || "").trim(),
      currency: (s.currency || "GBP").trim(),
      rate: toNum(s.rate, 0) ?? 0,
    }))
    // Filter out empty entries (must have serviceKey & label)
    .filter((s) => s.serviceKey && s.label);

  // qrPoints: array of { title, latitude, longitude, qrImage? }
  const qrPoints = Array.isArray(body.qrPoints) ? body.qrPoints : [];
  cleaned.qrPoints = qrPoints
    .map((p) => ({
      title: (p.title || "").trim(),
      latitude: toNum(p.latitude, undefined),
      longitude: toNum(p.longitude, undefined),
      qrImage: p.qrImage || undefined,
    }))
    // keep only complete points
    .filter(
      (p) =>
        p.title && Number.isFinite(p.latitude) && Number.isFinite(p.longitude)
    );

  // legacy passthrough
  if (body.qrCode) cleaned.qrCode = String(body.qrCode);

  return cleaned;
}

// --------- Create ---------
exports.createSite = async (req, res) => {
  try {
    const payload = normalizeSitePayload(req.body);

    // Basic required checks (Mongoose will also validate)
    if (!payload.siteOwner) {
      return res.status(400).json({ message: "siteOwner is required" });
    }
    if (
      !payload.siteName ||
      !payload.address ||
      !payload.city ||
      !payload.postalCode
    ) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const site = await Site.create(payload);

    await logActivity({
      type: "success",
      message: "New site created",
      details: `${site.siteName} - ${site.address}`,
    });

    return res.status(201).json({ message: "Site created successfully", site });
  } catch (err) {
    console.error("[createSite] error:", err);
    // If it is a validation error, expose details
    if (err.name === "ValidationError") {
      return res
        .status(400)
        .json({ message: "Validation failed", error: err.message });
    }
    return res.status(500).json({ message: "Failed to create site" });
  }
};

// --------- Get All ---------
exports.getSites = async (req, res) => {
  try {
    const sites = await Site.find()
      .sort({ createdAt: -1 })
      .populate("siteOwner", "customerName"); // include owner name
    return res.status(200).json(sites);
  } catch (err) {
    console.error("[getSites] error:", err);
    return res.status(500).json({ message: "Failed to fetch sites" });
  }
};

// --------- Get by ID ---------
exports.getSiteById = async (req, res) => {
  try {
    const site = await Site.findById(req.params.id).populate(
      "siteOwner",
      "customerName"
    );
    if (!site) return res.status(404).json({ message: "Site not found" });
    return res.status(200).json(site);
  } catch (err) {
    console.error("[getSiteById] error:", err);
    return res.status(500).json({ message: "Failed to fetch site" });
  }
};

// --------- Update ---------
exports.updateSite = async (req, res) => {
  try {
    const payload = normalizeSitePayload(req.body);

    const site = await Site.findByIdAndUpdate(req.params.id, payload, {
      new: true,
      runValidators: true, // enforce schema rules on update
    });

    if (!site) return res.status(404).json({ message: "Site not found" });

    await logActivity({
      type: "info",
      message: "Site updated",
      details: `${site.siteName} - ${site.address}`,
    });

    return res.status(200).json({ message: "Site updated", site });
  } catch (err) {
    console.error("[updateSite] error:", err);
    if (err.name === "ValidationError") {
      return res
        .status(400)
        .json({ message: "Validation failed", error: err.message });
    }
    return res.status(500).json({ message: "Failed to update site" });
  }
};

// --------- Delete ---------
exports.deleteSite = async (req, res) => {
  try {
    const site = await Site.findByIdAndDelete(req.params.id);
    if (!site) return res.status(404).json({ message: "Site not found" });

    await logActivity({
      type: "warning",
      message: "Site deleted",
      details: `${site.siteName} - ${site.address}`,
    });

    return res.status(200).json({ message: "Site deleted" });
  } catch (err) {
    console.error("[deleteSite] error:", err);
    return res.status(500).json({ message: "Failed to delete site" });
  }
};
