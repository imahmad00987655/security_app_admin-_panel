const SiteOwner = require("../models/SiteOwner");
const Site = require("../models/Site");
const Officer = require("../models/Officer");
const Shift = require("../models/Shift");
const Service = require("../models/Service");
const Activity = require("../models/Activity");
const moment = require("moment");

const getDashboardData = async (req, res) => {
  try {
    const siteOwnersCount = await SiteOwner.countDocuments();
    const sitesCount = await Site.countDocuments();
    const officersCount = await Officer.countDocuments();
    const activeShiftsCount = await Shift.countDocuments();

    const startOfMonth = moment().startOf("month").toDate();
    const endOfMonth = moment().endOf("month").toDate();

    const monthlyServices = await Service.find({
      createdAt: { $gte: startOfMonth, $lte: endOfMonth },
    });

    const monthlyRevenue = monthlyServices.reduce(
      (acc, service) => acc + (service.costPerHour || 0),
      0
    );

    // Fetch the 10 most recent activities
    const recentActivitiesRaw = await Activity.find()
      .sort({ createdAt: -1 })
      .limit(10);

    // Format activities with relative time
    const recentActivities = recentActivitiesRaw.map((activity) => ({
      type: activity.type,
      message: activity.message,
      details: activity.details,
      time: moment(activity.createdAt).fromNow(),
    }));

    res.status(200).json({
      siteOwners: {
        count: siteOwnersCount,
        change: "+8%",
      },
      protectedSites: {
        count: sitesCount,
        change: "+15%",
      },
      securityOfficers: {
        count: officersCount,
        change: "+5%",
      },
      activeShifts: {
        count: activeShiftsCount,
        status: "Current operations",
      },
      monthlyRevenue: {
        amount: monthlyRevenue,
        change: "+12.5%",
      },
      recentActivities,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Dashboard data fetch failed", error: error.message });
  }
};

module.exports = {
  getDashboardData,
};
