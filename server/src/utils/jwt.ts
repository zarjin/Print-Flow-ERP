import crypto from "crypto";
import JWT from "jsonwebtoken";
import { env } from "../config/env";
import type { UserRole } from "../generated/prisma/enums";

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  name: string;
  type: "access" | "refresh";
  jti?: string;
}

function getAccessSecret(): string {
  if (!env.JWT_ACCESS_TOKEN_SECRET) {
    throw new Error("JWT_ACCESS_TOKEN_SECRET is not configured");
  }
  return env.JWT_ACCESS_TOKEN_SECRET;
}

function getRefreshSecret(): string {
  if (!env.JWT_REFRESH_TOKEN_SECRET) {
    throw new Error("JWT_REFRESH_TOKEN_SECRET is not configured");
  }
  return env.JWT_REFRESH_TOKEN_SECRET;
}

export const generateAccessToken = (payload: Omit<JwtPayload, "type">): string => {
  return JWT.sign({ ...payload, type: "access" }, getAccessSecret(), {
    expiresIn: "15m",
  });
};

export const generateRefreshToken = (payload: Omit<JwtPayload, "type" | "jti">): string => {
  return JWT.sign(
    { ...payload, type: "refresh", jti: crypto.randomUUID() },
    getRefreshSecret(),
    {
      expiresIn: "7d",
    },
  );
};

export const verifyAccessToken = (token: string): JwtPayload => {
  const decoded = JWT.verify(token, getAccessSecret()) as JwtPayload;
  if (decoded.type !== "access") {
    throw new Error("Invalid access token type");
  }
  return decoded;
};

export const verifyRefreshToken = (token: string): JwtPayload => {
  const decoded = JWT.verify(token, getRefreshSecret()) as JwtPayload;
  if (decoded.type !== "refresh") {
    throw new Error("Invalid refresh token type");
  }
  return decoded;
};

export const hashToken = (token: string): string => {
  return crypto.createHash("sha256").update(token).digest("hex");
};

export const generateSixDigitCode = (): string => {
  return String(crypto.randomInt(100000, 1000000));
};
