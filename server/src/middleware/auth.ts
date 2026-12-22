import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/db";
import type { UserRole } from "../generated/prisma/enums";
import { AppError } from "../utils/apiResponse";
import { verifyAccessToken } from "../utils/jwt";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string | null;
  isEmailVerified: boolean;
  customerId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    const token = header.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = req.cookies?.accessToken as string | undefined;
  if (cookieToken) return cookieToken;
  return null;
}

async function resolveUser(token: string): Promise<AuthenticatedUser | null> {
  try {
    const payload = verifyAccessToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        department: true,
        isActive: true,
        isEmailVerified: true,
        customerProfile: { select: { id: true } },
      },
    });
    if (!user || !user.isActive) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      department: user.department,
      isEmailVerified: user.isEmailVerified,
      customerId: user.customerProfile?.id ?? null,
    };
  } catch {
    return null;
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    return next(new AppError(401, "Authentication required.", "UNAUTHORIZED"));
  }
  const user = await resolveUser(token);
  if (!user) {
    return next(new AppError(401, "Invalid or expired access token.", "INVALID_TOKEN"));
  }
  req.user = user;
  next();
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) return next();
  const user = await resolveUser(token);
  if (user) {
    req.user = user;
  }
  next();
}

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, "Authentication required.", "UNAUTHORIZED"));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(
          403,
          `Access denied. Required role: ${roles.join(", ")}.`,
          "FORBIDDEN",
        ),
      );
    }
    next();
  };
}
