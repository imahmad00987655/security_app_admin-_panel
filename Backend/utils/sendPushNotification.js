const admin = require("firebase-admin");
const fs = require("fs");
const path = require("path");

const serviceAccountPath = path.join(
  __dirname,
  "firebase-service-account.json"
);
const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));

if (!admin.apps.length) {
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
}

function normalizeData(data = {}) {
  const out = {};
  for (const [k, v] of Object.entries(data || {}))
    out[k] = v == null ? "" : String(v);
  return out;
}

async function sendPushNotification(fcmToken, title, body, data = {}) {
  const message = {
    token: fcmToken,
    notification: { title, body },
    data: {
      click_action: "FLUTTER_NOTIFICATION_CLICK",
      status: "done",
      ...normalizeData(data),
    },
    android: {
      priority: "high",
      notification: { channelId: "high_importance_channel", sound: "default" },
    },
    apns: { payload: { aps: { sound: "default" } } },
  };
  return admin.messaging().send(message);
}

async function sendPushNotificationToMany(tokens = [], title, body, data = {}) {
  const jobs = tokens.map((t) => sendPushNotification(t, title, body, data));
  const results = await Promise.allSettled(jobs);
  const success = results.filter((r) => r.status === "fulfilled").length;
  const failed = results.length - success;
  return { success, failed, results };
}

module.exports = { sendPushNotification, sendPushNotificationToMany };
