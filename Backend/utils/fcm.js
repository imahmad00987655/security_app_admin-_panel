// /utils/fcm.js
const admin = require("firebase-admin");

let app;
function getApp() {
  if (app) return app;

  // Option A: use GOOGLE_APPLICATION_CREDENTIALS env var (recommended)
  // Option B: explicitly load a service-account JSON file
  // const serviceAccount = require("../serviceAccountKey.json");
  // app = admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });

  app = admin.apps.length
    ? admin.app()
    : admin.initializeApp({
        credential: admin.credential.applicationDefault(),
      });

  return app;
}

function messaging() {
  return getApp().messaging();
}

/**
 * Send to ONE token
 * @param {string} token
 * @param {{title?:string, body?:string, imageUrl?:string, data?:Object}} payload
 * @param {(badToken:string)=>Promise<void>|void} [removeBadToken] optional cleanup callback
 */
async function sendToToken(token, payload, removeBadToken) {
  const message = {
    token,
    notification:
      payload.title || payload.body
        ? {
            title: payload.title || undefined,
            body: payload.body || undefined,
            imageUrl: payload.imageUrl || undefined,
          }
        : undefined,
    data: payload.data
      ? Object.fromEntries(
          Object.entries(payload.data).map(([k, v]) => [k, String(v)])
        )
      : undefined,
    android: { priority: "high" },
    apns: { headers: { "apns-priority": "10" } },
  };

  try {
    const res = await messaging().send(message);
    return { ok: true, id: res };
  } catch (err) {
    // Clean dead tokens: registration-token-not-registered, invalid-argument, etc.
    if (
      removeBadToken &&
      (err.code === "messaging/registration-token-not-registered" ||
        err.code === "messaging/invalid-argument")
    ) {
      await Promise.resolve(removeBadToken(token));
    }
    return { ok: false, error: err.code || err.message || String(err) };
  }
}

/**
 * Send to MANY tokens (FCM recommends <= 500 per batch; we’ll chunk)
 */
async function sendToTokens(tokens = [], payload, removeBadToken) {
  const CHUNK = 500;
  const results = [];
  for (let i = 0; i < tokens.length; i += CHUNK) {
    const batch = tokens.slice(i, i + CHUNK);
    // use sendEachForMulticast to get per-token results
    const res = await messaging().sendEachForMulticast({
      tokens: batch,
      notification:
        payload.title || payload.body
          ? {
              title: payload.title || undefined,
              body: payload.body || undefined,
              imageUrl: payload.imageUrl || undefined,
            }
          : undefined,
      data: payload.data
        ? Object.fromEntries(
            Object.entries(payload.data).map(([k, v]) => [k, String(v)])
          )
        : undefined,
      android: { priority: "high" },
      apns: { headers: { "apns-priority": "10" } },
    });

    res.responses.forEach((r, idx) => {
      const t = batch[idx];
      if (r.success) {
        results.push({ token: t, ok: true, id: r.messageId });
      } else {
        const code = r.error?.code || "";
        if (
          removeBadToken &&
          (code === "messaging/registration-token-not-registered" ||
            code === "messaging/invalid-argument")
        ) {
          // fire and forget
          Promise.resolve(removeBadToken(t)).catch(() => {});
        }
        results.push({ token: t, ok: false, error: code || String(r.error) });
      }
    });
  }
  return results;
}

module.exports = {
  sendToToken,
  sendToTokens,
};
