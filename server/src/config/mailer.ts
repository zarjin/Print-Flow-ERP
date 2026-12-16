import "dotenv/config";
import nodemailer, { type SentMessageInfo } from "nodemailer";

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

function getRequiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getMailerTransport() {
  const host = getRequiredEnv("SMTP_HOST");
  const port = Number(getRequiredEnv("SMTP_PORT"));

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_PORT must be a valid port number");
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user: getRequiredEnv("SMTP_USER"),
      pass: getRequiredEnv("SMTP_PASS"),
    },
  });
}

export const transporter = getMailerTransport();

export async function verifyMailer() {
  return transporter.verify();
}

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text?: string,
): Promise<SentMessageInfo> {
  const options: SendEmailOptions = { to, subject, html, text };

  return transporter.sendMail({
    from: process.env.SMTP_FROM?.trim() || `"BannerHub" <${getRequiredEnv("SMTP_USER")}>`,
    to: options.to,
    subject: options.subject,
    html: options.html,
    text: options.text,
  });
}
