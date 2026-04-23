// controllers/metaController.js (or wherever this handler lives)
const Service = require("../models/Service");
const Site = require("../models/Site");
const Officer = require("../models/Officer");

// helper: make a stable key from a service name if model doesn't store one
const keyFromName = (name = "") =>
  String(name).toLowerCase().replace(/\s+/g, "-");

// helper: normalize one rate row
function mapRateRow(r = {}) {
  return {
    serviceKey: String(r.serviceKey || ""),
    label: String(r.label || ""),
    currency: String(r.currency || "GBP"),
    rate: Number(r.rate || 0),
  };
}

/** GET /api/meta */
exports.getMetaData = async (req, res) => {
  try {
    // SERVICES (include serviceKey if your model has it; otherwise build from name)
    const services = await Service.find({})
      .select("_id serviceName serviceType description serviceKey")
      .lean();

    // SITES (active) — include serviceRates
    const sites = await Site.find({ status: "active" })
      .select("_id siteName serviceRates")
      .lean();

    // OFFICERS (active) — include serviceRates
    const officers = await Officer.find({ status: "active" })
      .select("_id staffName serviceRates")
      .lean();

    res.json({
      services: services.map((s) => ({
        _id: String(s._id),
        serviceName: s.serviceName,
        serviceType: s.serviceType,
        description: s.description,
        // ensure frontend always gets a key
        serviceKey: s.serviceKey || keyFromName(s.serviceName),
      })),

      sites: sites.map((s) => ({
        _id: String(s._id),
        siteName: s.siteName,
        serviceRates: Array.isArray(s.serviceRates)
          ? s.serviceRates.map(mapRateRow)
          : [],
      })),

      officers: officers.map((o) => ({
        _id: String(o._id),
        staffName: o.staffName,
        serviceRates: Array.isArray(o.serviceRates)
          ? o.serviceRates.map(mapRateRow)
          : [],
      })),
    });
  } catch (err) {
    console.error("[getMetaData] error:", err);
    res.status(500).json({ message: "Failed to fetch metadata" });
  }
};
