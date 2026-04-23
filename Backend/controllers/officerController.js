const Officer = require("../models/Officer");
const logActivity = require("../utils/logActivity");

// Normalize serviceRates array safely
function normalizeServiceRates(arr) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((s) => ({
      serviceKey: String(s.serviceKey || "").trim(),
      label: String(s.label || "").trim(),
      currency: String(s.currency || "GBP").trim(),
      rate: Number.isFinite(Number(s.rate)) ? Number(s.rate) : 0,
    }))
    .filter((s) => s.serviceKey && s.label);
}

// Create
exports.createOfficer = async (req, res) => {
  try {
    const body = { ...req.body };

    // Coerce dates if sent as strings
    if (body.licenseExpiryDate)
      body.licenseExpiryDate = new Date(body.licenseExpiryDate);
    if (body.visaExpiryDate)
      body.visaExpiryDate = new Date(body.visaExpiryDate);

    // Service rates
    body.serviceRates = normalizeServiceRates(body.serviceRates);

    const officer = await Officer.create(body); // pre("save") will hash password

    await logActivity({
      type: "success",
      message: "New officer onboarded",
      details: `${officer.staffName} - SIA #${officer.siaLicenseNumber}`,
    });

    // Never return password
    const safe = officer.toObject();
    delete safe.password;

    res
      .status(201)
      .json({ message: "Officer created successfully", officer: safe });
  } catch (err) {
    console.error("createOfficer error:", err);
    res
      .status(500)
      .json({ message: "Failed to create officer", error: err.message });
  }
};

// Update (partial)
exports.updateOfficer = async (req, res) => {
  try {
    const officer = await Officer.findById(req.params.id);
    if (!officer) return res.status(404).json({ message: "Officer not found" });

    const {
      staffName,
      phoneNumber,
      email,
      password, // optional
      address,
      siaLicenseNumber,
      licenseExpiryDate,
      visaType,
      visaExpiryDate,
      status,
      serviceRates,
    } = req.body || {};

    if (typeof staffName === "string") officer.staffName = staffName.trim();

    if (typeof req.body.employeeCode === "string") {
      officer.employeeCode = req.body.employeeCode.trim();
    }

    if (typeof phoneNumber === "string")
      officer.phoneNumber = phoneNumber.trim();
    if (typeof email === "string") officer.email = email.toLowerCase().trim();
    if (typeof address === "string") officer.address = address;
    if (typeof siaLicenseNumber === "string")
      officer.siaLicenseNumber = siaLicenseNumber.trim();
    if (typeof status === "string") officer.status = status;

    if (licenseExpiryDate)
      officer.licenseExpiryDate = new Date(licenseExpiryDate);
    if (visaExpiryDate) officer.visaExpiryDate = new Date(visaExpiryDate);
    if (typeof visaType === "string") officer.visaType = visaType;

    // Only set password if provided (pre-save will hash)
    if (typeof password === "string" && password.trim().length >= 8) {
      officer.password = password.trim();
    }

    // Replace serviceRates if provided
    if (typeof serviceRates !== "undefined") {
      officer.serviceRates = normalizeServiceRates(serviceRates);
    }

    await officer.save();

    await logActivity({
      type: "info",
      message: "Officer details updated",
      details: `${officer.staffName} (ID: ${officer._id})`,
    });

    const safe = officer.toObject();
    delete safe.password;

    res.status(200).json({ message: "Officer updated", officer: safe });
  } catch (err) {
    console.error("updateOfficer error:", err);
    res
      .status(500)
      .json({ message: "Failed to update officer", error: err.message });
  }
};

// Get All
exports.getOfficers = async (req, res) => {
  try {
    const officers = await Officer.find()
      .select("-password")
      .sort({ createdAt: -1 });
    res.status(200).json(officers);
  } catch (err) {
    console.error("getOfficers error:", err);
    res
      .status(500)
      .json({ message: "Failed to fetch officers", error: err.message });
  }
};

// Get by ID
exports.getOfficerById = async (req, res) => {
  try {
    const officer = await Officer.findById(req.params.id).select("-password");
    if (!officer) return res.status(404).json({ message: "Officer not found" });
    res.status(200).json(officer);
  } catch (err) {
    console.error("getOfficerById error:", err);
    res
      .status(500)
      .json({ message: "Failed to fetch officer", error: err.message });
  }
};

// Delete
exports.deleteOfficer = async (req, res) => {
  try {
    const officer = await Officer.findByIdAndDelete(req.params.id);
    if (!officer) return res.status(404).json({ message: "Officer not found" });

    await logActivity({
      type: "warning",
      message: "Officer removed",
      details: `${officer.staffName} (ID: ${officer._id})`,
    });

    res.status(200).json({ message: "Officer deleted" });
  } catch (err) {
    console.error("deleteOfficer error:", err);
    res
      .status(500)
      .json({ message: "Failed to delete officer", error: err.message });
  }
};
