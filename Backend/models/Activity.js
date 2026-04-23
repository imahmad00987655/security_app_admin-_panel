const mongoose = require("mongoose");

const activitySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["success", "info", "warning", "error"],
      default: "info",
    },
    message: String,
    details: String,
    performedBy: {
      type: String, // You can later convert this to reference an Admin/User
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Activity", activitySchema);
