const express = require("express");
const router = express.Router();
const { getMetaData } = require("../controllers/metaController");

// GET /api/meta
router.get("/", getMetaData);

module.exports = router;
