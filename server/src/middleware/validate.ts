import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import { AppError, type FieldError } from "../utils/apiResponse";

function formatZodIssues(error: z.ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    message: issue.message,
  }));
}

export function validateBody<T extends z.ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(
        new AppError(
          400,
          "Validation failed. Please review the highlighted fields.",
          "VALIDATION_ERROR",
          formatZodIssues(result.error),
        ),
      );
    }
    req.body = result.data;
    next();
  };
}
