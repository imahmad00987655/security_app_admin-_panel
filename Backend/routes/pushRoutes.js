// /routes/pushRoutes.js
const express = require("express");
const router = express.Router();
const authUser = require("../middlewares/authUserMiddleware");
const {
  sendToRawToken,
  sendToOfficer,
  sendToSiteOwner,
  broadcast,
} = require("../controllers/pushController");

router.post("/push/send", authUser, sendToRawToken);
router.post("/push/officers/:id", authUser, sendToOfficer);
router.post("/push/site-owners/:id", authUser, sendToSiteOwner);
router.post("/push/broadcast", authUser, broadcast);

module.exports = router;
