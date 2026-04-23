// utils/time.js
function hhmmUTC(d) {
  if (!d) return null;
  const x = d instanceof Date ? d : new Date(d);
  const H = String(x.getUTCHours()).padStart(2, "0");
  const M = String(x.getUTCMinutes()).padStart(2, "0");
  return `${H}:${M}`;
}

function isoUTC(d) {
  return d ? new Date(d).toISOString() : null;
}

// Format "HH:mm" in a provided IANA time zone (e.g., 'Asia/Karachi')
function hhmmInTZ(d, tz) {
  if (!d) return null;
  const x = d instanceof Date ? d : new Date(d);
  const fmt = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: tz || "UTC",
  });
  // Output like "13:45"
  return fmt.format(x);
}

// ISO string *as if* displayed in given TZ (useful if you want local ISO-like)
function localPartsInTZ(d, tz) {
  const x = d instanceof Date ? d : new Date(d);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
    .formatToParts(x)
    .reduce((acc, p) => ((acc[p.type] = p.value), acc), {});
  // 2025-10-15T21:31:51 (no Z; it's "local" in tz)
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

module.exports = { hhmmUTC, isoUTC, hhmmInTZ, localPartsInTZ };
