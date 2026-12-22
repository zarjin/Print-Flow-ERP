import fs from "fs";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { optionalAuth, requireAuth, requireRoles } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { eventHub } from "../services/events";
import { createNotifications, getUserIdsByRoles } from "../services/notifications";
import {
  ORDER_DETAIL_INCLUDE,
  createOrderWithWorkflow,
  recomputeOrderPaymentsTx,
  serializeOrderDetail,
  serializeOrderSummary,
} from "../services/workflow.service";
import { AppError, buildPaginationMeta, parsePagination, sendSuccess } from "../utils/apiResponse";
import { roundMoney } from "../utils/decimal";
import { removeStoredFile, resolveSafeLocalPath, storeUploadedFile, uploadMiddleware } from "../utils/storage";
import {
  STAGE_LABELS,
  WORKFLOW_STAGES,
  isOrderDelayed,
  isStaffRole,
} from "../utils/workflow";

const router = Router();

const workflowStageEnum = z.enum([
  "ORDER_CREATED",
  "DESIGN_REVIEW",
  "DESIGN_APPROVAL",
  "PRE_PRESS",
  "PRINTING_QUEUE",
  "PRINTING",
  "FINISHING",
  "QUALITY_CONTROL",
  "PACKAGING",
  "READY_FOR_DELIVERY",
  "DELIVERED",
]);

const orderItemSchema = z.object({
  inventoryItemId: z.string().trim().optional().nullable(),
  name: z.string().trim().min(1).max(150),
  description: z.string().trim().max(400).optional().nullable(),
  quantity: z.number().positive(),
  unitPrice: z.number().min(0),
  materialQty: z.number().min(0).optional(),
});

const createOrderSchema = z.object({
  customerId: z.string().trim().min(1, "Customer is required."),
  title: z.string().trim().min(2, "Order title is required.").max(160),
  description: z.string().trim().max(2000).optional().nullable(),
  printType: z
    .enum(["OFFSET", "DIGITAL", "LARGE_FORMAT", "SCREEN", "FLEX", "PACKAGING", "OTHER"])
    .default("DIGITAL"),
  quantity: z.number().int().min(1).default(1),
  widthMm: z.number().positive().optional().nullable(),
  heightMm: z.number().positive().optional().nullable(),
  substrate: z.string().trim().max(120).optional().nullable(),
  colorMode: z.string().trim().max(60).optional().nullable(),
  finishingSpec: z.string().trim().max(400).optional().nullable(),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  dueDate: z.string().optional().nullable(),
  discount: z.number().min(0).optional(),
  tax: z.number().min(0).optional(),
  subtotalOverride: z.number().min(0).optional(),
  assignedToId: z.string().trim().optional().nullable(),
  items: z.array(orderItemSchema).optional(),
});

const updateOrderSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  printType: z
    .enum(["OFFSET", "DIGITAL", "LARGE_FORMAT", "SCREEN", "FLEX", "PACKAGING", "OTHER"])
    .optional(),
  quantity: z.number().int().min(1).optional(),
  widthMm: z.number().positive().optional().nullable(),
  heightMm: z.number().positive().optional().nullable(),
  substrate: z.string().trim().max(120).optional().nullable(),
  colorMode: z.string().trim().max(60).optional().nullable(),
  finishingSpec: z.string().trim().max(400).optional().nullable(),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
  status: z.enum(["ACTIVE", "ON_HOLD", "CANCELLED"]).optional(),
  dueDate: z.string().optional().nullable(),
  discount: z.number().min(0).optional(),
  tax: z.number().min(0).optional(),
  assignedToId: z.string().trim().optional().nullable(),
});

const commentSchema = z.object({
  body: z.string().trim().min(1, "Comment cannot be empty.").max(2000),
  stage: workflowStageEnum.optional().nullable(),
  isInternal: z.boolean().default(true),
});

function parseDueDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(400, "Invalid due date format.", "INVALID_DATE");
  }
  return parsed;
}

// Public / authenticated tracking lookup by unique tracking ID (safe non-sensitive summary for unauth)
router.get("/track/:trackingId", optionalAuth, async (req, res) => {
  const trackingId = String(req.params.trackingId).trim().toUpperCase();
  const order = await prisma.order.findUnique({
    where: { trackingId },
    include: {
      customer: { select: { name: true, companyName: true, userId: true } },
      stages: {
        orderBy: { sequence: "asc" },
        select: {
          stage: true,
          sequence: true,
          status: true,
          startedAt: true,
          completedAt: true,
        },
      },
      workflowHistory: {
        orderBy: { createdAt: "desc" },
        take: 15,
        select: {
          id: true,
          stage: true,
          toStage: true,
          toStatus: true,
          action: true,
          createdAt: true,
        },
      },
    },
  });

  if (!order) {
    throw new AppError(404, `No printing order found with tracking ID "${trackingId}".`, "NOT_FOUND");
  }

  return sendSuccess(res, {
    id: order.id,
    trackingId: order.trackingId,
    title: order.title,
    printType: order.printType,
    quantity: order.quantity,
    priority: order.priority,
    currentStage: order.currentStage,
    currentStageLabel: STAGE_LABELS[order.currentStage],
    progressPercent: order.progressPercent,
    status: order.status,
    isDelayed: isOrderDelayed(order),
    dueDate: order.dueDate,
    deliveredAt: order.deliveredAt,
    customerName: order.customer.companyName || order.customer.name,
    stages: order.stages.map((s) => ({
      ...s,
      label: STAGE_LABELS[s.stage],
    })),
    timeline: order.workflowHistory.map((h) => ({
      ...h,
      stageLabel: STAGE_LABELS[h.stage],
      toStageLabel: h.toStage ? STAGE_LABELS[h.toStage] : null,
    })),
  });
});

// List printing orders with search, filters, sorting, and pagination
router.get("/", requireAuth, async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
  const search = String(req.query.search ?? "").trim();
  const stage = String(req.query.stage ?? "").trim();
  const status = String(req.query.status ?? "").trim();
  const priority = String(req.query.priority ?? "").trim();
  const paymentStatus = String(req.query.paymentStatus ?? "").trim();
  const assignedToId = String(req.query.assignedToId ?? "").trim();
  const customerId = String(req.query.customerId ?? "").trim();
  const delayed = req.query.delayed === "true";
  const awaitingApproval = req.query.awaitingApproval === "true";
  const sortBy = String(req.query.sortBy ?? "createdAt");
  const sortDir = req.query.sortDir === "asc" ? "asc" : "desc";

  const where: any = { isArchived: false };

  // Customers only see their own orders
  if (req.user!.role === "CUSTOMER") {
    if (!req.user!.customerId) {
      return sendSuccess(res, [], { meta: buildPaginationMeta(page, limit, 0) });
    }
    where.customerId = req.user!.customerId;
  } else if (customerId) {
    where.customerId = customerId;
  }

  if (search) {
    where.OR = [
      { trackingId: { contains: search, mode: "insensitive" } },
      { title: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
      { customer: { name: { contains: search, mode: "insensitive" } } },
      { customer: { companyName: { contains: search, mode: "insensitive" } } },
    ];
  }

  if (stage && WORKFLOW_STAGES.includes(stage as any)) {
    where.currentStage = stage;
  }
  if (status && ["ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"].includes(status)) {
    where.status = status;
  }
  if (priority && ["LOW", "NORMAL", "HIGH", "URGENT"].includes(priority)) {
    where.priority = priority;
  }
  if (paymentStatus && ["UNPAID", "PARTIAL", "PAID", "REFUNDED"].includes(paymentStatus)) {
    where.paymentStatus = paymentStatus;
  }
  if (assignedToId) {
    where.assignedToId = assignedToId;
  }
  if (delayed) {
    where.status = { in: ["ACTIVE", "ON_HOLD"] };
    where.currentStage = { not: "DELIVERED" };
    where.dueDate = { lt: new Date() };
  }
  if (awaitingApproval) {
    where.status = { in: ["ACTIVE", "ON_HOLD"] };
    where.OR = [
      ...(where.OR ?? []),
      { currentStage: "DESIGN_APPROVAL" },
      { stages: { some: { status: "AWAITING_APPROVAL" } } },
    ];
    if (search) {
      // Combine search AND awaitingApproval cleanly
      const searchOr = [
        { trackingId: { contains: search, mode: "insensitive" } },
        { title: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
        { customer: { name: { contains: search, mode: "insensitive" } } },
        { customer: { companyName: { contains: search, mode: "insensitive" } } },
      ];
      delete where.OR;
      where.AND = [
        { OR: searchOr },
        {
          OR: [
            { currentStage: "DESIGN_APPROVAL" },
            { stages: { some: { status: "AWAITING_APPROVAL" } } },
          ],
        },
      ];
    }
  }

  const allowedSortFields = new Set([
    "createdAt",
    "updatedAt",
    "dueDate",
    "priority",
    "progressPercent",
    "totalAmount",
    "trackingId",
  ]);
  const orderByField = allowedSortFields.has(sortBy) ? sortBy : "createdAt";

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [orderByField]: sortDir },
      include: {
        customer: { select: { id: true, code: true, name: true, companyName: true, phone: true } },
        assignedTo: { select: { id: true, name: true, role: true } },
        createdBy: { select: { id: true, name: true, role: true } },
        stages: {
          select: { stage: true, status: true },
        },
      },
    }),
    prisma.order.count({ where }),
  ]);

  return sendSuccess(
    res,
    orders.map((order) => serializeOrderSummary(order)),
    { meta: buildPaginationMeta(page, limit, total) },
  );
});

router.get("/:id", requireAuth, async (req, res) => {
  const id = String(req.params.id);
  const order = await prisma.order.findUnique({
    where: { id },
    include: ORDER_DETAIL_INCLUDE,
  });

  if (!order) {
    throw new AppError(404, "Order not found.", "NOT_FOUND");
  }
  if (req.user!.role === "CUSTOMER" && order.customerId !== req.user!.customerId) {
    throw new AppError(403, "You do not have access to this order.", "FORBIDDEN");
  }

  return sendSuccess(res, serializeOrderDetail(order, req.user!.role));
});

router.post(
  "/",
  requireAuth,
  requireRoles("ADMIN", "MANAGER", "SALES"),
  validateBody(createOrderSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof createOrderSchema>;
    const created = await createOrderWithWorkflow({
      ...body,
      dueDate: parseDueDate(body.dueDate),
      createdById: req.user!.id,
    });

    return sendSuccess(res, serializeOrderDetail(created, req.user!.role), {
      status: 201,
      message: `Printing order ${created.trackingId} created.`,
    });
  },
);

router.patch(
  "/:id",
  requireAuth,
  requireRoles("ADMIN", "MANAGER", "SALES"),
  validateBody(updateOrderSchema),
  async (req, res) => {
    const id = String(req.params.id);
    const body = req.body as z.infer<typeof updateOrderSchema>;

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.order.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, "Order not found.", "NOT_FOUND");

      if (existing.status === "COMPLETED" && body.status && body.status !== "ACTIVE") {
        throw new AppError(409, "Cannot change status of a delivered order.", "INVALID_TRANSITION");
      }

      const discount = body.discount !== undefined ? roundMoney(body.discount) : Number(existing.discount);
      const tax = body.tax !== undefined ? roundMoney(body.tax) : Number(existing.tax);
      const totalAmount = roundMoney(Math.max(0, Number(existing.subtotal) - discount + tax));

      await tx.order.update({
        where: { id },
        data: {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.printType !== undefined ? { printType: body.printType } : {}),
          ...(body.quantity !== undefined ? { quantity: body.quantity } : {}),
          ...(body.widthMm !== undefined ? { widthMm: body.widthMm } : {}),
          ...(body.heightMm !== undefined ? { heightMm: body.heightMm } : {}),
          ...(body.substrate !== undefined ? { substrate: body.substrate } : {}),
          ...(body.colorMode !== undefined ? { colorMode: body.colorMode } : {}),
          ...(body.finishingSpec !== undefined ? { finishingSpec: body.finishingSpec } : {}),
          ...(body.priority !== undefined ? { priority: body.priority } : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.dueDate !== undefined ? { dueDate: parseDueDate(body.dueDate) } : {}),
          ...(body.assignedToId !== undefined ? { assignedToId: body.assignedToId } : {}),
          discount,
          tax,
          totalAmount,
        },
      });

      if (body.status && body.status !== existing.status) {
        await tx.workflowHistory.create({
          data: {
            orderId: id,
            stage: existing.currentStage,
            fromStage: existing.currentStage,
            toStage: existing.currentStage,
            action: `ORDER_${body.status}`,
            note: `Order status changed from ${existing.status} to ${body.status}.`,
            performedById: req.user!.id,
          },
        });
      }

      await recomputeOrderPaymentsTx(tx, id);
      return tx.order.findUniqueOrThrow({ where: { id }, include: ORDER_DETAIL_INCLUDE });
    });

    eventHub.broadcast({
      type: "order.updated",
      customerId: updated.customerId,
      payload: { orderId: updated.id, trackingId: updated.trackingId, status: updated.status },
    });

    return sendSuccess(res, serializeOrderDetail(updated, req.user!.role), {
      message: "Order updated.",
    });
  },
);

// Comments (internal + customer-visible)
router.post("/:id/comments", requireAuth, validateBody(commentSchema), async (req, res) => {
  const id = String(req.params.id);
  const body = req.body as z.infer<typeof commentSchema>;

  const order = await prisma.order.findUnique({
    where: { id },
    include: { customer: { select: { userId: true } } },
  });
  if (!order) throw new AppError(404, "Order not found.", "NOT_FOUND");
  if (req.user!.role === "CUSTOMER" && order.customerId !== req.user!.customerId) {
    throw new AppError(403, "You can only comment on your own orders.", "FORBIDDEN");
  }

  const isInternal = isStaffRole(req.user!.role) ? body.isInternal : false;

  const comment = await prisma.orderComment.create({
    data: {
      orderId: id,
      stage: body.stage ?? order.currentStage,
      authorId: req.user!.id,
      body: body.body,
      isInternal,
    },
    include: {
      author: { select: { id: true, name: true, email: true, role: true } },
    },
  });

  const recipients = new Set<string>(await getUserIdsByRoles(["ADMIN", "MANAGER"]));
  if (order.assignedToId) recipients.add(order.assignedToId);
  if (!isInternal && order.customer.userId) recipients.add(order.customer.userId);
  recipients.delete(req.user!.id);

  await createNotifications({
    userIds: [...recipients],
    orderId: id,
    type: "COMMENT_ADDED",
    title: `New comment on ${order.trackingId}`,
    message: `${req.user!.name}: ${body.body.slice(0, 120)}`,
  });

  eventHub.broadcast({
    type: "comment.added",
    customerId: isInternal ? null : order.customerId,
    payload: { orderId: id, commentId: comment.id, isInternal },
  });

  return sendSuccess(
    res,
    {
      ...comment,
      stageLabel: comment.stage ? STAGE_LABELS[comment.stage] : null,
    },
    { status: 201, message: "Comment posted." },
  );
});

// Attachments upload (Cloudinary when configured, local disk fallback otherwise)
router.post(
  "/:id/attachments",
  requireAuth,
  uploadMiddleware.single("file"),
  async (req, res) => {
    const id = String(req.params.id);
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) throw new AppError(404, "Order not found.", "NOT_FOUND");
    if (req.user!.role === "CUSTOMER" && order.customerId !== req.user!.customerId) {
      throw new AppError(403, "You can only attach files to your own orders.", "FORBIDDEN");
    }

    if (!req.file) {
      throw new AppError(400, "Please attach a file using the 'file' form field.", "FILE_REQUIRED");
    }

    const stageRaw = String(req.body?.stage ?? "").trim();
    const stage = WORKFLOW_STAGES.includes(stageRaw as any) ? (stageRaw as any) : order.currentStage;
    const allowedCategories = ["DESIGN", "PROOF", "PRINT_READY", "QC_REPORT", "DELIVERY_PROOF", "OTHER"];
    const catRaw = String(req.body?.category ?? "OTHER").trim();
    const category = allowedCategories.includes(catRaw) ? (catRaw as any) : "OTHER";

    const stored = await storeUploadedFile(req.file, id);

    const attachment = await prisma.orderAttachment.create({
      data: {
        orderId: id,
        stage,
        uploadedById: req.user!.id,
        originalName: stored.originalName,
        storageKey: stored.storageKey,
        url: stored.url,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        storageProvider: stored.storageProvider,
        category,
      },
      include: {
        uploadedBy: { select: { id: true, name: true, email: true, role: true } },
      },
    });

    await prisma.workflowHistory.create({
      data: {
        orderId: id,
        stage,
        fromStage: stage,
        toStage: stage,
        action: "ATTACHMENT_UPLOADED",
        note: `Uploaded ${attachment.originalName} (${category}).`,
        performedById: req.user!.id,
      },
    });

    eventHub.broadcast({
      type: "attachment.uploaded",
      customerId: order.customerId,
      payload: { orderId: id, attachmentId: attachment.id, fileName: attachment.originalName },
    });

    return sendSuccess(
      res,
      {
        ...attachment,
        stageLabel: attachment.stage ? STAGE_LABELS[attachment.stage] : null,
        downloadUrl:
          attachment.storageProvider === "local"
            ? `/api/v1/orders/${id}/attachments/${attachment.id}/download`
            : attachment.url,
      },
      { status: 201, message: "File uploaded." },
    );
  },
);

router.get("/:id/attachments/:attachmentId/download", requireAuth, async (req, res) => {
  const id = String(req.params.id);
  const attachmentId = String(req.params.attachmentId);

  const attachment = await prisma.orderAttachment.findFirst({
    where: { id: attachmentId, orderId: id },
    include: { order: { select: { customerId: true } } },
  });
  if (!attachment) throw new AppError(404, "Attachment not found.", "NOT_FOUND");
  if (req.user!.role === "CUSTOMER" && attachment.order.customerId !== req.user!.customerId) {
    throw new AppError(403, "Access denied.", "FORBIDDEN");
  }

  if (attachment.storageProvider === "cloudinary") {
    return res.redirect(attachment.url);
  }

  const filePath = resolveSafeLocalPath(attachment.storageKey);
  if (!fs.existsSync(filePath)) {
    throw new AppError(404, "Attachment file is missing from storage.", "FILE_MISSING");
  }

  res.setHeader("Content-Type", attachment.mimeType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${attachment.originalName.replace(/"/g, "")}"`,
  );
  return fs.createReadStream(filePath).pipe(res);
});

router.delete("/:id/attachments/:attachmentId", requireAuth, async (req, res) => {
  const id = String(req.params.id);
  const attachmentId = String(req.params.attachmentId);

  const attachment = await prisma.orderAttachment.findFirst({
    where: { id: attachmentId, orderId: id },
    include: { order: { select: { customerId: true } } },
  });
  if (!attachment) throw new AppError(404, "Attachment not found.", "NOT_FOUND");

  const isManager = ["ADMIN", "MANAGER"].includes(req.user!.role);
  if (!isManager && attachment.uploadedById !== req.user!.id) {
    throw new AppError(403, "You can only delete files you uploaded.", "FORBIDDEN");
  }

  await prisma.orderAttachment.delete({ where: { id: attachment.id } });
  await removeStoredFile(attachment.storageProvider, attachment.storageKey);

  eventHub.broadcast({
    type: "attachment.deleted",
    customerId: attachment.order.customerId,
    payload: { orderId: id, attachmentId },
  });

  return sendSuccess(res, { deleted: true }, { message: "Attachment deleted." });
});

export default router;
