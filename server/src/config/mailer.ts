import nodemailer, { type SentMessageInfo, type Transporter } from "nodemailer";
import { env, isSmtpConfigured } from "./env";

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

let cachedTransporter: Transporter | null = null;

function getRequiredEnv(name: "SMTP_HOST" | "SMTP_PORT" | "SMTP_USER" | "SMTP_PASS") {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getMailerTransport(): Transporter {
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

export function getOrCreateTransporter(): Transporter | null {
  if (!isSmtpConfigured()) {
    return null;
  }
  if (!cachedTransporter) {
    cachedTransporter = getMailerTransport();
  }
  return cachedTransporter;
}

export const transporter = getOrCreateTransporter();

export async function verifyMailer() {
  const active = getOrCreateTransporter();
  if (!active) {
    throw new Error("SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS.");
  }
  return active.verify();
}

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text?: string,
  replyTo?: string,
): Promise<SentMessageInfo | null> {
  const active = getOrCreateTransporter();
  if (!active) {
    if (env.NODE_ENV !== "test") {
      console.info(`[mailer] SMTP not configured; skipped email to ${to} (${subject})`);
    }
    return null;
  }

  const options: SendEmailOptions = { to, subject, html, text, replyTo };

  return active.sendMail({
    from: env.SMTP_FROM || `"Print Flow ERP" <${getRequiredEnv("SMTP_USER")}>`,
    to: options.to,
    subject: options.subject,
    html: options.html,
    text: options.text,
    replyTo: options.replyTo,
  });
}
