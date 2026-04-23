const Activity = require("../models/Activity");

const logActivity = async ({ type, message, details, performedBy }) => {
  try {
    await Activity.create({ type, message, details, performedBy });
  } catch (error) {
    console.error("Failed to log activity:", error.message);
  }
};

module.exports = logActivity;
