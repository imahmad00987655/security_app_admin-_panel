const SiteOwner = require("../models/SiteOwner");
const Site = require("../models/Site");
const Shift = require("../models/Shift");
const Officer = require("../models/Officer");
const logActivity = require("../utils/logActivity");
const mongoose = require("mongoose");

exports.createSiteOwner = async (req, res) => {
  try {
    const owner = await SiteOwner.create(req.body);

    // Log activity
    await logActivity({
      type: "success",
      message: "New site owner registered",
      details: `${owner.customerName} - ${owner.address}`,
    });

    res.status(201).json({ message: "Site owner added", owner });
  } catch (err) {
    res
      .status(500)
      .json({ message: "Failed to create site owner", error: err.message });
  }
};

exports.updateSiteOwner = async (req, res) => {
  try {
    const owner = await SiteOwner.findById(req.params.id);
    if (!owner) {
      return res.status(404).json({ message: "Site owner not found" });
    }

    // Update only the fields sent in the request
    Object.keys(req.body).forEach((key) => {
      owner[key] = req.body[key];
    });

    // If password is not provided, it won't change
    // If it is provided, pre("save") hook will hash it
    await owner.save();

    // Log activity
    await logActivity({
      type: "info",
      message: "Site owner updated",
      details: `${owner.customerName} - ${owner.address}`,
    });

    res.status(200).json({ message: "Site owner updated", owner });
  } catch (err) {
    res.status(500).json({ message: "Failed to update site owner" });
  }
};

exports.getSiteOwners = async (req, res) => {
  try {
    const owners = await SiteOwner.find().select("-password"); // hides password
    res.json(owners);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch site owners" });
  }
};

exports.getSiteOwnerById = async (req, res) => {
  try {
    const owner = await SiteOwner.findById(req.params.id);
    if (!owner)
      return res.status(404).json({ message: "Site owner not found" });
    res.status(200).json(owner);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch site owner" });
  }
};

exports.deleteSiteOwner = async (req, res) => {
  try {
    const owner = await SiteOwner.findByIdAndDelete(req.params.id);
    if (!owner)
      return res.status(404).json({ message: "Site owner not found" });

    // Log activity
    await logActivity({
      type: "warning",
      message: "Site owner deleted",
      details: `${owner.customerName} - ${owner.address}`,
    });

    res.status(200).json({ message: "Site owner deleted" });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete site owner" });
  }
};

// Mobile Side APIS
// 1. Get all sites of logged-in site owner
exports.getMySites = async (req, res) => {
  try {
    const ownerId = req.user?.id;

    if (!ownerId) {
      return res.status(401).json({ message: "Unauthorized: no user id" });
    }

    // Validate ownerId is a proper ObjectId
    if (!mongoose.isValidObjectId(ownerId)) {
      return res.status(400).json({ message: "Invalid user id" });
    }

    // Fetch owner info (excluding password)
    const owner = await SiteOwner.findById(ownerId)
      .select("-password -__v") // hide sensitive fields
      .lean();

    if (!owner) {
      return res.status(404).json({ message: "Site owner not found" });
    }

    // Fetch sites owned by this owner
    const sites = await Site.find({ siteOwner: ownerId }).lean();

    return res.status(200).json({
      owner,
      sites,
    });
  } catch (err) {
    return res.status(500).json({
      message: "Failed to fetch sites",
      ...(process.env.NODE_ENV !== "production" && { error: err.message }),
    });
  }
};

// 2. Get detailed info of a site + shifts + staff
exports.getSiteDetails = async (req, res) => {
  try {
    const siteId = req.params.id;
    const ownerId = req.user?.id;

    console.log("[getSiteDetails] siteId:", siteId, "ownerId:", ownerId);

    const site = await Site.findOne({ _id: siteId, siteOwner: ownerId });
    if (!site) {
      console.warn("[getSiteDetails] No site found for", { siteId, ownerId });
      return res.status(404).json({ message: "Site not found" });
    }

    console.log("[getSiteDetails] Found site:", site.siteName);

    const shifts = await Shift.find({ siteName: site.siteName })
      .populate("serviceType")
      .populate("officerAssignments.officer");

    console.log("[getSiteDetails] Found shifts:", shifts.length);

    return res.status(200).json({ site, shifts });
  } catch (err) {
    console.error("[getSiteDetails] ERROR", {
      message: err.message,
      stack: err.stack,
      siteId: req.params.id,
      user: req.user,
    });

    return res.status(500).json({
      message: "Failed to fetch site details",
      ...(process.env.NODE_ENV !== "production" && { error: err.message }),
    });
  }
};

// 3. Get completed shifts only
exports.getCompletedShifts = async (req, res) => {
  try {
    const sites = await Site.find({ siteOwner: req.user.id });
    const siteNames = sites.map((s) => s.siteName);

    const completedShifts = await Shift.find({
      siteName: { $in: siteNames },
      status: "Completed",
    }).populate("officerAssignments.officer");

    res.status(200).json({ completedShifts });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch completed shifts" });
  }
};

// 4. Get shift stats (total shifts, total hours, total staff) per siteOwner
exports.getShiftStats = async (req, res) => {
  try {
    const sites = await Site.find({ siteOwner: req.user.id });
    const siteNames = sites.map((s) => s.siteName);

    const shifts = await Shift.find({
      siteName: { $in: siteNames },
      status: "Completed",
    });

    const totalShifts = shifts.length;
    const totalHours = shifts.reduce((sum, shift) => {
      return (
        sum +
        shift.officerAssignments.reduce(
          (innerSum, a) => innerSum + a.duration,
          0
        )
      );
    }, 0);
    const uniqueStaff = new Set();
    shifts.forEach((shift) => {
      shift.officerAssignments.forEach((a) =>
        uniqueStaff.add(a.officer.toString())
      );
    });

    res.status(200).json({
      totalShifts,
      totalHours,
      totalStaff: uniqueStaff.size,
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to calculate shift stats" });
  }
};
