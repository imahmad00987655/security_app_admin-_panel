// /controllers/pushController.js
const Officer = require("../models/Officer");
const SiteOwner = require("../models/SiteOwner");

// ⬇️ If your helper is CommonJS (module.exports = {...})
// const { sendPushNotification, sendPushNotificationToMany } = require("../utils/sendPushNotification");

// ⬇️ If your helper is ESM (export ... from "../utils/sendPushNotification.js"),
// use dynamic import so this CJS file can still consume it:
async function getHelper() {
  const mod = await import("../utils/sendPushNotification.js");
  return {
    sendPushNotification: mod.sendPushNotification,
    sendPushNotificationToMany: mod.sendPushNotificationToMany,
  };
}

/** POST /api/push/send   { token, title, body, data? } */
exports.sendToRawToken = async (req, res) => {
  try {
    const { token, title, body, data } = req.body || {};
    if (!token) return res.status(400).json({ message: "token is required" });
    if (!title && !body)
      return res.status(400).json({ message: "title or body is required" });

    const { sendPushNotification } = await getHelper();
    const id = await sendPushNotification(
      token,
      title || "",
      body || "",
      data || {}
    );
    return res.status(200).json({ ok: true, messageId: id });
  } catch (err) {
    return res
      .status(500)
      .json({ ok: false, error: err?.code || err?.message || String(err) });
  }
};

/** POST /api/push/officers/:id   { title, body, data? } */
exports.sendToOfficer = async (req, res) => {
  try {
    const { title, body, data } = req.body || {};
    if (!title && !body)
      return res.status(400).json({ message: "title or body is required" });

    const officer = await Officer.findById(req.params.id).lean();
    if (!officer) return res.status(404).json({ message: "Officer not found" });

    const tokens = (officer.fcmTokens || [])
      .map((t) => t.token)
      .filter(Boolean);
    if (!tokens.length)
      return res
        .status(200)
        .json({ message: "No tokens on officer", success: 0, failed: 0 });

    const { sendPushNotificationToMany } = await getHelper();
    const { success, failed } = await sendPushNotificationToMany(
      tokens,
      title || "",
      body || "",
      {
        ...(data || {}),
        officerId: officer._id.toString(),
      }
    );

    return res
      .status(200)
      .json({ message: `Success ${success}, Failed ${failed}` });
  } catch (err) {
    return res.status(500).json({ error: err?.message || String(err) });
  }
};

/** POST /api/push/site-owners/:id   { title, body, data? } */
exports.sendToSiteOwner = async (req, res) => {
  try {
    const { title, body, data } = req.body || {};
    if (!title && !body)
      return res.status(400).json({ message: "title or body is required" });

    const owner = await SiteOwner.findById(req.params.id).lean();
    if (!owner)
      return res.status(404).json({ message: "Site owner not found" });

    const tokens = (owner.fcmTokens || []).map((t) => t.token).filter(Boolean);
    if (!tokens.length)
      return res
        .status(200)
        .json({ message: "No tokens on site owner", success: 0, failed: 0 });

    const { sendPushNotificationToMany } = await getHelper();
    const { success, failed } = await sendPushNotificationToMany(
      tokens,
      title || "",
      body || "",
      {
        ...(data || {}),
        siteOwnerId: owner._id.toString(),
      }
    );

    return res
      .status(200)
      .json({ message: `Success ${success}, Failed ${failed}` });
  } catch (err) {
    return res.status(500).json({ error: err?.message || String(err) });
  }
};

/**
 * POST /api/push/broadcast
 * body: { officerIds?: string[], siteOwnerIds?: string[], title, body, data? }
 */
exports.broadcast = async (req, res) => {
  try {
    const {
      officerIds = [],
      siteOwnerIds = [],
      title,
      body,
      data,
    } = req.body || {};
    if (!title && !body)
      return res.status(400).json({ message: "title or body is required" });

    const [officers, owners] = await Promise.all([
      officerIds.length
        ? Officer.find({ _id: { $in: officerIds } }, { fcmTokens: 1 }).lean()
        : Promise.resolve([]),
      siteOwnerIds.length
        ? SiteOwner.find(
            { _id: { $in: siteOwnerIds } },
            { fcmTokens: 1 }
          ).lean()
        : Promise.resolve([]),
    ]);

    const tokens = [
      ...officers.flatMap((o) => (o.fcmTokens || []).map((t) => t.token)),
      ...owners.flatMap((o) => (o.fcmTokens || []).map((t) => t.token)),
    ].filter(Boolean);

    if (!tokens.length) {
      return res
        .status(200)
        .json({ message: "No tokens", success: 0, failed: 0, total: 0 });
    }

    const { sendPushNotificationToMany } = await getHelper();
    const { success, failed } = await sendPushNotificationToMany(
      tokens,
      title || "",
      body || "",
      data || {}
    );

    return res
      .status(200)
      .json({
        message: `Success ${success}, Failed ${failed}`,
        total: tokens.length,
      });
  } catch (err) {
    return res.status(500).json({ error: err?.message || String(err) });
  }
};
