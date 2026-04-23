// controllers/subUserController.js
const bcrypt = require("bcryptjs");
const Admin = require("../models/Admin");

// Small helper to whitelist fields
const pick = (obj = {}, keys = []) =>
  keys.reduce((acc, k) => {
    if (obj[k] !== undefined) acc[k] = obj[k];
    return acc;
  }, {});

// GET /sub-users
exports.getSubUsers = async (req, res) => {
  try {
    const { search = "", role, status, sort = "-createdAt" } = req.query;

    // Build query
    const query = {};
    if (search) {
      query.$or = [
        { fullName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { phone: { $regex: search, $options: "i" } },
      ];
    }
    if (role) query.role = role;
    if (status) query.status = status;

    const data = await Admin.find(query)
      .select("-password") // never return password
      .sort(sort);

    res.status(200).json({ data, total: data.length });
  } catch (err) {
    res.status(500).json({ message: "Something went wrong" });
  }
};

// GET /sub-users/:id
exports.getSubUserById = async (req, res) => {
  try {
    const user = await Admin.findById(req.params.id).select("-password");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.status(200).json(user);
  } catch (err) {
    console.error("getSubUserById error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// POST /sub-users
exports.createSubUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    const exists = await Admin.findOne({ email });
    if (exists) {
      return res.status(400).json({ message: "Email already in use" });
    }

    // Let Admin pre-save hook hash if you use `new Admin().save()`
    const doc = new Admin({
      fullName: req.body.fullName,
      email,
      password, // pre-save will hash
      role: req.body.role || "viewer",
      status: req.body.status || "active",
      phone: req.body.phone,
      notes: req.body.notes,
    });

    const saved = await doc.save();
    const safe = saved.toObject();
    delete safe.password;

    res.status(201).json(safe);
  } catch (err) {
    console.error("createSubUser error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// PATCH /sub-users/:id
exports.updateSubUser = async (req, res) => {
  try {
    const { id } = req.params;

    // Prevent self-demotion/block/delete if you want
    // if (req.user.id === id) return res.status(400).json({ message: "Cannot modify your own account here" });

    const allowed = ["fullName", "email", "role", "status", "phone", "notes"];
    const updates = pick(req.body, allowed);

    // Handle password reset via this endpoint (optional)
    if (req.body.password) {
      const salt = await bcrypt.genSalt(10);
      updates.password = await bcrypt.hash(req.body.password, salt);
    }

    const updated = await Admin.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
      context: "query",
    }).select("-password");

    if (!updated) return res.status(404).json({ message: "User not found" });

    res.status(200).json(updated);
  } catch (err) {
    console.error("updateSubUser error:", err);
    // Handle duplicate email gracefully
    if (err?.code === 11000 && err?.keyPattern?.email) {
      return res.status(400).json({ message: "Email already in use" });
    }
    res.status(500).json({ message: "Something went wrong" });
  }
};

// DELETE /sub-users/:id
exports.deleteSubUser = async (req, res) => {
  try {
    const { id } = req.params;

    // Optional: avoid deleting yourself
    if (req.admin && req.admin.id === id) {
      return res
        .status(400)
        .json({ message: "You cannot delete your own account" });
    }

    const deleted = await Admin.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ message: "User not found" });

    res.status(200).json({ message: "Deleted successfully" });
  } catch (err) {
    console.error("deleteSubUser error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// PATCH /sub-users/:id/toggle-block
exports.toggleBlockSubUser = async (req, res) => {
  try {
    const { id } = req.params;

    // Optional: avoid blocking yourself
    if (req.admin && req.admin.id === id) {
      return res
        .status(400)
        .json({ message: "You cannot block your own account" });
    }

    const user = await Admin.findById(id);
    if (!user) return res.status(404).json({ message: "User not found" });

    user.status = user.status === "active" ? "blocked" : "active";
    await user.save();

    const safe = user.toObject();
    delete safe.password;

    res.status(200).json(safe);
  } catch (err) {
    console.error("toggleBlockSubUser error:", err);
    res.status(500).json({ message: "Something went wrong" });
  }
};
