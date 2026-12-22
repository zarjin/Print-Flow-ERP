import type { Response } from "express";

export interface FieldError {
  field: string;
  message: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly errors?: FieldError[];

  constructor(
    statusCode: number,
    message: string,
    code = "REQUEST_ERROR",
    errors?: FieldError[],
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;
  }
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  options?: { status?: number; message?: string; meta?: PaginationMeta },
) {
  return res.status(options?.status ?? 200).json({
    success: true,
    ...(options?.message ? { message: options.message } : {}),
    data,
    ...(options?.meta ? { meta: options.meta } : {}),
  });
}

export function sendError(
  res: Response,
  statusCode: number,
  message: string,
  code = "INTERNAL_ERROR",
  errors?: FieldError[],
) {
  return res.status(statusCode).json({
    success: false,
    message,
    code,
    ...(errors?.length ? { errors } : {}),
  });
}

export function parsePagination(query: Record<string, unknown>) {
  const rawPage = Number(query.page ?? 1);
  const rawLimit = Number(query.limit ?? 20);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, Math.floor(rawLimit)) : 20;
  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

export function buildPaginationMeta(
  page: number,
  limit: number,
  total: number,
): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
