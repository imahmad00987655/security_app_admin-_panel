const nodemailer = require("nodemailer");
const dotenv = require("dotenv");

dotenv.config();

const transporter = nodemailer.createTransport({
  host: process.env.HETZNER_SMTP_HOST,
  port: 587,
  auth: {
    user: process.env.HETZNER_EMAIL,
    pass: process.env.HETZNER_PASSWORD,
  },
});

const sendEmail = async (to, subject, html) => {
  const mailOptions = {
    from: `"Falcon FM" <${process.env.HETZNER_EMAIL}>`,
    to,
    subject,
    html,
  };

  await transporter.sendMail(mailOptions);
};

module.exports = sendEmail;
