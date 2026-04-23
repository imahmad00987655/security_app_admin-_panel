// utils/dateOnly.js
exports.asDateOnly = function asDateOnly(d) {
  if (!d) return d;
  if (d instanceof Date) {
    return new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    );
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d));
  if (m) {
    const y = Number(m[1]),
      mo = Number(m[2]) - 1,
      da = Number(m[3]);
    return new Date(Date.UTC(y, mo, da));
  }
  return new Date(d);
};

exports.iso = function iso(d) {
  return exports.asDateOnly(d)?.toISOString()?.slice(0, 10);
};
