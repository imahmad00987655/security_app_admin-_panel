// utils/firebase.js
const admin = require("firebase-admin");

// OPTION A: Load from a Service Account JSON file via env path (recommended)
// process.env.GOOGLE_APPLICATION_CREDENTIALS should point to the JSON file.
//
// OPTION B (often easier on PaaS): Put the service account JSON into an env var
// FIREBASE_SERVICE_ACCOUNT (as valid JSON string), then parse it:
let creds;
if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  creds = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
}

if (!admin.apps.length) {
  admin.initializeApp({
    credential: creds
      ? admin.credential.cert(creds)
      : admin.credential.applicationDefault(),
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET, // e.g. "my-app.appspot.com"
  });
}

const bucket = admin.storage().bucket();

/**
 * Upload a buffer to Firebase Storage (Google Cloud Storage) and return a public URL.
 * @param {Buffer} buffer
 * @param {string} destinationPath - e.g. "incidents/{siteId}/{uuid}-{originalName}"
 * @param {string} contentType - e.g. "image/jpeg"
 * @returns {Promise<{ url: string, path: string }>}
 */
async function uploadBuffer(buffer, destinationPath, contentType) {
  const file = bucket.file(destinationPath);

  await file.save(buffer, {
    metadata: { contentType },
    resumable: false,
    validation: "crc32c",
    public: true, // makes the file publicly readable; remove if you prefer signed URLs
  });

  // If you don't want public objects, comment out public: true above and use:
  // const [url] = await file.getSignedUrl({
  //   action: "read",
  //   expires: "2099-12-31", // long-lived signed URL
  // });
  // return { url, path: destinationPath };

  // Public URL form:
  const url = `https://storage.googleapis.com/${bucket.name}/${encodeURI(
    destinationPath
  )}`;
  return { url, path: destinationPath };
}

module.exports = { uploadBuffer };
