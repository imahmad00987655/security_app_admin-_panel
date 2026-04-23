// controllers/serviceController.js
const Service = require("../models/Service");
const logActivity = require("../utils/logActivity");

// Allowed enum per model
const ALLOWED_TYPES = ["per-hour", "per-visit"];

// CREATE
exports.createService = async (req, res) => {
  try {
    const { serviceName, description = "", serviceType } = req.body || {};

    // Basic validation to give clear API errors (model will also validate)
    if (!serviceName || typeof serviceName !== "string") {
      return res.status(400).json({ message: "serviceName is required" });
    }
    if (!serviceType || !ALLOWED_TYPES.includes(serviceType)) {
      return res
        .status(400)
        .json({
          message: `serviceType must be one of: ${ALLOWED_TYPES.join(", ")}`,
        });
    }

    // Only persist known fields
    const service = new Service({
      serviceName: serviceName.trim(),
      description: (description || "").trim(),
      serviceType,
    });

    const saved = await service.save();

    // Optional activity log
    await logActivity({
      type: "success",
      message: "New service created",
      details: `Service "${saved.serviceName}" created (${saved.serviceType})`,
    });

    return res.status(201).json({
      message: "Service created successfully",
      service: saved,
    });
  } catch (err) {
    console.error("Error creating service:", err);
    return res
      .status(500)
      .json({ message: "Failed to create service", error: err.message });
  }
};

// UPDATE
exports.updateService = async (req, res) => {
  const { id } = req.params;
  const { serviceName, description, serviceType } = req.body || {};

  try {
    // Build a safe update object with only allowed fields
    const update = {};
    if (typeof serviceName === "string")
      update.serviceName = serviceName.trim();
    if (typeof description === "string")
      update.description = description.trim();

    if (typeof serviceType !== "undefined") {
      if (!ALLOWED_TYPES.includes(serviceType)) {
        return res
          .status(400)
          .json({
            message: `serviceType must be one of: ${ALLOWED_TYPES.join(", ")}`,
          });
      }
      update.serviceType = serviceType;
    }

    const updatedService = await Service.findByIdAndUpdate(id, update, {
      new: true,
      runValidators: true, // enforce schema validators (e.g., required, enum)
    });

    if (!updatedService) {
      return res.status(404).json({ message: "Service not found" });
    }

    return res
      .status(200)
      .json({
        message: "Service updated successfully",
        service: updatedService,
      });
  } catch (error) {
    console.error("❌ Error updating service:", error);
    return res
      .status(500)
      .json({ message: "Failed to update service", error: error.message });
  }
};

// GET ALL
exports.getServices = async (req, res) => {
  try {
    const services = await Service.find().sort("-createdAt");
    // Return in an envelope for consistency (frontend is already tolerant of both shapes)
    return res.status(200).json({ data: services });
  } catch (err) {
    console.error("❌ getServices error:", err);
    return res
      .status(500)
      .json({ message: "Failed to fetch services", error: err.message });
  }
};

// DELETE
exports.deleteService = async (req, res) => {
  try {
    const service = await Service.findByIdAndDelete(req.params.id);

    if (!service) {
      return res.status(404).json({ message: "Service not found" });
    }

    await logActivity({
      type: "warning",
      message: "Service deleted",
      details: `Deleted service "${service.serviceName}"`,
    });

    return res.status(200).json({ message: "Service deleted" });
  } catch (err) {
    console.error("❌ deleteService error:", err);
    return res
      .status(500)
      .json({ message: "Failed to delete service", error: err.message });
  }
};
