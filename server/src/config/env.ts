import { config } from "dotenv";

config({ path: [".env.local", ".env"] });

export const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: Number(process.env.PORT) || 4000,
  DATABASE_URL: process.env.DATABASE_URL?.trim() || "",
  CLIENT_URL: process.env.CLIENT_URL?.trim() || "http://localhost:5173",
  JWT_ACCESS_TOKEN_SECRET: process.env.JWT_ACCESS_TOKEN_SECRET?.trim() || "",
  JWT_REFRESH_TOKEN_SECRET: process.env.JWT_REFRESH_TOKEN_SECRET?.trim() || "",
  UPLOAD_DIR: process.env.UPLOAD_DIR?.trim() || "uploads",
  MAX_UPLOAD_MB: Math.max(1, Number(process.env.MAX_UPLOAD_MB) || 15),
  SMTP_HOST: process.env.SMTP_HOST?.trim() || "",
  SMTP_PORT: process.env.SMTP_PORT?.trim() || "",
  SMTP_USER: process.env.SMTP_USER?.trim() || "",
  SMTP_PASS: process.env.SMTP_PASS?.trim() || "",
  SMTP_FROM: process.env.SMTP_FROM?.trim() || "",
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME?.trim() || "",
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY?.trim() || "",
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET?.trim() || "",
};

export function getAllowedOrigins(): string[] {
  return env.CLIENT_URL.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function isSmtpConfigured(): boolean {
  const port = Number(env.SMTP_PORT);
  return Boolean(
    env.SMTP_HOST &&
      Number.isInteger(port) &&
      port >= 1 &&
      port <= 65535 &&
      env.SMTP_USER &&
      env.SMTP_PASS,
  );
}
