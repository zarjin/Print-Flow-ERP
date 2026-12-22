import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";
import cloudinary, { isCloudinaryConfigured } from "../config/cloudinary";
import { env } from "../config/env";
import { AppError } from "./apiResponse";

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "image/tiff",
  "application/pdf",
  "application/postscript",
  "application/vnd.adobe.illustrator",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/zip",
  "text/plain",
  "text/csv",
]);

const ALLOWED_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
  ".tif",
  ".tiff",
  ".pdf",
  ".ai",
  ".eps",
  ".psd",
  ".docx",
  ".xlsx",
  ".zip",
  ".txt",
  ".csv",
]);

export function getUploadRootDir(): string {
  const dir = path.resolve(process.cwd(), env.UPLOAD_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_MB * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mimeAllowed = ALLOWED_MIME_TYPES.has(file.mimetype);
    const extAllowed = ALLOWED_EXTENSIONS.has(ext);
    if (!mimeAllowed && !extAllowed) {
      return cb(
        new AppError(
          400,
          `Unsupported file type (${file.mimetype || ext || "unknown"}). Allowed: images, PDF, AI/EPS/PSD, Office docs, CSV, TXT, ZIP.`,
          "UNSUPPORTED_FILE_TYPE",
        ),
      );
    }
    cb(null, true);
  },
});

export interface StoredFileResult {
  storageProvider: "cloudinary" | "local";
  storageKey: string;
  url: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

function sanitizeBaseName(name: string): string {
  return path
    .basename(name)
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 120);
}

export async function storeUploadedFile(
  file: Express.Multer.File,
  orderId: string,
): Promise<StoredFileResult> {
  const safeOriginal = sanitizeBaseName(file.originalname);
  const ext = path.extname(safeOriginal).toLowerCase();

  if (isCloudinaryConfigured()) {
    const folder = `print-flow-erp/orders/${orderId}`;
    const result = await new Promise<{ public_id: string; secure_url: string }>(
      (resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder,
            resource_type: "auto",
            public_id: `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
          },
          (error, uploaded) => {
            if (error || !uploaded) {
              return reject(error ?? new Error("Cloudinary upload failed"));
            }
            resolve({
              public_id: uploaded.public_id,
              secure_url: uploaded.secure_url,
            });
          },
        );
        stream.end(file.buffer);
      },
    );

    return {
      storageProvider: "cloudinary",
      storageKey: result.public_id,
      url: result.secure_url,
      originalName: safeOriginal,
      mimeType: file.mimetype || "application/octet-stream",
      sizeBytes: file.size,
    };
  }

  // Local disk fallback when Cloudinary credentials are not set
  const rootDir = getUploadRootDir();
  const orderDir = path.join(rootDir, orderId);
  fs.mkdirSync(orderDir, { recursive: true });
  const storedFileName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;
  const fullPath = path.join(orderDir, storedFileName);
  fs.writeFileSync(fullPath, file.buffer);

  return {
    storageProvider: "local",
    storageKey: `${orderId}/${storedFileName}`,
    url: `/api/v1/orders/${orderId}/attachments/download`,
    originalName: safeOriginal,
    mimeType: file.mimetype || "application/octet-stream",
    sizeBytes: file.size,
  };
}

export function resolveSafeLocalPath(storageKey: string): string {
  const rootDir = getUploadRootDir();
  const resolved = path.resolve(rootDir, storageKey);
  if (!resolved.startsWith(rootDir + path.sep)) {
    throw new AppError(400, "Invalid attachment path.", "INVALID_PATH");
  }
  return resolved;
}

export async function removeStoredFile(
  storageProvider: string,
  storageKey: string,
): Promise<void> {
  if (storageProvider === "cloudinary" && isCloudinaryConfigured()) {
    try {
      await cloudinary.uploader.destroy(storageKey);
    } catch {
      // Best-effort cleanup
    }
    return;
  }
  try {
    const filePath = resolveSafeLocalPath(storageKey);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Best-effort cleanup
  }
}
