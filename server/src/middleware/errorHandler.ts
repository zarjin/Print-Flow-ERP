import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { Prisma } from "../generated/prisma/client";
import { env } from "../config/env";
import { AppError, sendError } from "../utils/apiResponse";

export function notFoundHandler(req: Request, res: Response) {
  return sendError(
    res,
    404,
    `Endpoint not found: ${req.method} ${req.originalUrl}`,
    "NOT_FOUND",
  );
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.message, err.code, err.errors);
  }

  if (err instanceof multer.MulterError) {
    const msg =
      err.code === "LIMIT_FILE_SIZE"
        ? `File exceeds maximum allowed size (${env.MAX_UPLOAD_MB} MB).`
        : err.message;
    return sendError(res, 400, msg, "UPLOAD_ERROR");
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      const target = (err.meta?.target as string[] | string | undefined) ?? "field";
      const label = Array.isArray(target) ? target.join(", ") : String(target);
      return sendError(res, 409, `A record with that ${label} already exists.`, "CONFLICT");
    }
    if (err.code === "P2025") {
      return sendError(res, 404, "Requested record was not found.", "NOT_FOUND");
    }
    if (err.code === "P2003") {
      return sendError(
        res,
        409,
        "Cannot complete operation because related records depend on this item.",
        "FOREIGN_KEY_CONSTRAINT",
      );
    }
  }

  if (err instanceof SyntaxError && "body" in err) {
    return sendError(res, 400, "Invalid JSON payload.", "INVALID_JSON");
  }

  console.error("[error]", err);
  return sendError(res, 500, "An unexpected server error occurred.", "INTERNAL_ERROR");
}
