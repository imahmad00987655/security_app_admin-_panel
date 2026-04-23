require("./firebase"); // ensures firebase-admin is initialized
const admin = require("firebase-admin");
const { DateTime } = require("luxon");
const SiteOwner = require("../models/SiteOwner");

/** Upsert an FCM token for a user (Officer or SiteOwner) */
async function addFcmTokenToUser(Model, userId, { token, platform, deviceId }) {
  if (!token) return;

  // Dedup by token; update lastSeenAt if already present
  await Model.updateOne(
    { _id: userId, "fcmTokens.token": token },
    {
      $set: {
        "fcmTokens.$.lastSeenAt": new Date(),
        "fcmTokens.$.platform": platform || "unknown",
        "fcmTokens.$.deviceId": deviceId || undefined,
      },
    }
  );

  // If not present, push it
  const doc = await Model.findOne({
    _id: userId,
    "fcmTokens.token": token,
  }).lean();
  if (!doc) {
    await Model.updateOne(
      { _id: userId },
      {
        $push: {
          fcmTokens: {
            token,
            platform: platform || "unknown",
            deviceId: deviceId || undefined,
            lastSeenAt: new Date(),
            createdAt: new Date(),
          },
        },
      }
    );
  }
}

/** Remove an FCM token (useful on logout) */
async function removeFcmTokenFromUser(Model, userId, token) {
  if (!token) return;
  await Model.updateOne({ _id: userId }, { $pull: { fcmTokens: { token } } });
}

/** Send to many tokens; returns firebase result */
async function sendToTokens(tokens, { title, body, data }) {
  const clean = Array.from(
    new Set((tokens || []).map((t) => t && String(t).trim()).filter(Boolean))
  );
  if (clean.length === 0)
    return { successCount: 0, failureCount: 0, responses: [] };

  const android = {
    priority: "high",
    notification: { sound: "default" }, // 👈 no channelId forced
  };

  const res = await admin.messaging().sendEachForMulticast({
    tokens: clean,
    notification: { title, body },
    data: Object.fromEntries(
      Object.entries(data || {}).map(([k, v]) => [k, String(v)])
    ),
    android,
    apns: { payload: { aps: { sound: "default", contentAvailable: true } } },
  });

  // ✅ Log problems so you can spot project/token issues immediately
  if (res.failureCount) {
    res.responses.forEach((r, i) => {
      if (!r.success) {
        console.error("FCM failure", {
          token: clean[i],
          code: r.error?.code,
          message: r.error?.message,
        });
      }
    });
  }

  return res;
}
/** Prune invalid/expired tokens from a single user's doc */
async function pruneInvalidTokens(Model, userId, tokens, responses) {
  const bad = [];
  responses.forEach((r, i) => {
    if (r.success) return;
    const code = r.error?.code || "";
    // common invalid codes:
    if (
      code.includes("registration-token-not-registered") ||
      code.includes("invalid-registration-token") ||
      code.includes("messaging/registration-token-not-registered") ||
      code.includes("messaging/invalid-registration-token")
    ) {
      bad.push(tokens[i]);
    }
  });
  if (bad.length) {
    await Model.updateOne(
      { _id: userId },
      { $pull: { fcmTokens: { token: { $in: bad } } } }
    );
  }
}

/** Notify the SiteOwner (shift.clientId) that an officer booked on/off */
async function notifyOwnersShiftEvent({
  shift,
  officer,
  type,
  tz = "UTC",
  occurrenceDate,
}) {
  try {
    if (!shift?.clientId) return;

    const owner = await SiteOwner.findById(shift.clientId)
      .select("fcmTokens contactName customerName")
      .lean();
    if (!owner || !owner.fcmTokens?.length) return;

    const siteName = shift.site?.siteName || "Site";
    const when = DateTime.now()
      .setZone(tz)
      .toFormat("ccc, dd LLL yyyy • HH:mm");
    const title = type === "book_on" ? "Shift Booked On" : "Shift Booked Off";
    const body =
      type === "book_on"
        ? `${
            officer?.staffName || "Officer"
          } started the shift at ${siteName} • ${when} (${tz}).`
        : `${
            officer?.staffName || "Officer"
          } completed the shift at ${siteName} • ${when} (${tz}).`;

    const tokens = owner.fcmTokens.map((x) => x.token).filter(Boolean);

    const res = await sendToTokens(tokens, {
      title,
      body,
      data: {
        type: type === "book_on" ? "shift_book_on" : "shift_book_off",
        shiftId: String(shift._id),
        occurrenceDate: occurrenceDate
          ? new Date(occurrenceDate).toISOString().slice(0, 10)
          : "",
        siteName: siteName,
      },
    });

    // prune invalid tokens
    if (res.responses?.length) {
      await pruneInvalidTokens(SiteOwner, owner._id, tokens, res.responses);
    }
  } catch (e) {
    console.warn("notifyOwnersShiftEvent error:", e?.message || e);
  }
}

module.exports = {
  addFcmTokenToUser,
  removeFcmTokenFromUser,
  sendToTokens,
  notifyOwnersShiftEvent,
};
