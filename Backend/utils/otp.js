// utils/otp.js
const bcrypt = require("bcryptjs");

exports.generateOtp = () => {
  // 6-digit, zero-padded
  const code = String(Math.floor(100000 + Math.random() * 900000));
  return code;
};

exports.hashOtp = async (code) => {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(code, salt);
};

exports.verifyOtp = (code, hash) => bcrypt.compare(code, hash);
