const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");
const routes = require("./routes");
const { notFound, errorHandler } = require("./middlewares/errorHandler");

const app = express();

// Security middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(morgan("dev"));

// ✅ Root route (http://localhost:5000/)
app.get("/", (req, res) => {
  res.status(200).send("Welcome to the secure backend API 🚀");
});

// API routes (http://localhost:5000/api/)
app.use("/api", routes);

// Error handling
app.use(notFound);
app.use(errorHandler);

module.exports = app;
