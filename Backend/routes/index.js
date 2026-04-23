const express = require("express");
const router = express.Router();

// Test base route
router.get("/", (req, res) => {
  res.status(200).send("API is running securely 🚀");
});

// Future routes
router.use("/auth", require("./auth"));
router.use("/admins", require("./admin"));
router.use("/site-owners", require("./siteOwners"));
router.use("/sites", require("./sites"));
router.use("/officers", require("./officers"));
router.use("/shifts", require("./shifts"));
router.use("/services", require("./services"));
router.use("/subusers", require("./subuser"));
router.use("/meta", require("./meta"));
router.use("/mobile", require("./officersmobile"));
router.use("/", require("./pushRoutes"));

// ✅ New route for Site Owner shift views & reports
router.use("/owner-shifts", require("./ownerShiftRoutes"));
module.exports = router;
