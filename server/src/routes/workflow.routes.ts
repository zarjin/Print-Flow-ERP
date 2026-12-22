import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import {
  serializeOrderDetail,
  assignOrderStage,
  transitionOrderStage,
} from "../services/workflow.service";
import { AppError, sendSuccess } from "../utils/apiResponse";
import {
  STAGE_ALLOWED_ROLES,
  STAGE_DESCRIPTIONS,
  STAGE_LABELS,
  STAGE_SHORT_LABELS,
  VALID_REWORK_TARGETS,
  WORKFLOW_STAGES,
} from "../utils/workflow";

const router = Router();

const stageEnum = z.enum([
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

const transitionSchema = z.object({
  status: z.enum([
    "PENDING",
    "IN_PROGRESS",
    "AWAITING_APPROVAL",
    "COMPLETED",
    "BLOCKED",
    "SKIPPED",
  ]),
  note: z.string().trim().max(1000).optional(),
  assignedToId: z.string().trim().optional().nullable(),
});

const assignSchema = z.object({
  assignedToId: z.string().trim().nullable(),
  dueAt: z.string().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

// Workflow metadata dictionary for frontend consistency
router.get("/workflow/stages", requireAuth, (_req, res) => {
  const metadata = WORKFLOW_STAGES.map((stage, index) => ({
    stage,
    sequence: index + 1,
    label: STAGE_LABELS[stage],
    shortLabel: STAGE_SHORT_LABELS[stage],
    description: STAGE_DESCRIPTIONS[stage],
    allowedRoles: STAGE_ALLOWED_ROLES[stage],
    reworkTargets: VALID_REWORK_TARGETS[stage] ?? [],
  }));
  return sendSuccess(res, metadata);
});

// Get stage history for an order
router.get("/orders/:id/history", requireAuth, async (req, res) => {
  const orderId = String(req.params.id);
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, customerId: true },
  });
  if (!order) throw new AppError(404, "Order not found.", "NOT_FOUND");
  if (req.user!.role === "CUSTOMER" && order.customerId !== req.user!.customerId) {
    throw new AppError(403, "Access denied.", "FORBIDDEN");
  }

  const history = await prisma.workflowHistory.findMany({
    where: { orderId },
    orderBy: { createdAt: "desc" },
    include: {
      performedBy: { select: { id: true, name: true, email: true, role: true } },
    },
  });

  return sendSuccess(
    res,
    history.map((h) => ({
      ...h,
      stageLabel: STAGE_LABELS[h.stage],
      fromStageLabel: h.fromStage ? STAGE_LABELS[h.fromStage] : null,
      toStageLabel: h.toStage ? STAGE_LABELS[h.toStage] : null,
    })),
  );
});

// Update / advance / rework a printing workflow stage
router.patch(
  "/orders/:id/stages/:stage",
  requireAuth,
  validateBody(transitionSchema),
  async (req, res) => {
    const orderId = String(req.params.id);
    const parsedStage = stageEnum.safeParse(req.params.stage);
    if (!parsedStage.success) {
      throw new AppError(400, "Invalid workflow stage.", "INVALID_STAGE");
    }

    const body = req.body as z.infer<typeof transitionSchema>;
    const updated = await transitionOrderStage({
      orderId,
      targetStage: parsedStage.data,
      status: body.status,
      note: body.note,
      assignedToId: body.assignedToId,
      actor: {
        id: req.user!.id,
        name: req.user!.name,
        role: req.user!.role,
        customerId: req.user!.customerId,
      },
    });

    return sendSuccess(res, serializeOrderDetail(updated, req.user!.role), {
      message: `Workflow updated to ${STAGE_LABELS[updated.currentStage]}.`,
    });
  },
);

// Assign responsible employee / target due time to a stage
router.patch(
  "/orders/:id/stages/:stage/assign",
  requireAuth,
  validateBody(assignSchema),
  async (req, res) => {
    const orderId = String(req.params.id);
    const parsedStage = stageEnum.safeParse(req.params.stage);
    if (!parsedStage.success) {
      throw new AppError(400, "Invalid workflow stage.", "INVALID_STAGE");
    }
    const body = req.body as z.infer<typeof assignSchema>;
    const dueAt = body.dueAt ? new Date(body.dueAt) : body.dueAt === null ? null : undefined;
    if (dueAt instanceof Date && Number.isNaN(dueAt.getTime())) {
      throw new AppError(400, "Invalid due date.", "INVALID_DATE");
    }

    const updated = await assignOrderStage({
      orderId,
      stage: parsedStage.data,
      assignedToId: body.assignedToId,
      dueAt,
      notes: body.notes,
      actor: {
        id: req.user!.id,
        name: req.user!.name,
        role: req.user!.role,
      },
    });

    return sendSuccess(res, serializeOrderDetail(updated, req.user!.role), {
      message: "Stage assignment updated.",
    });
  },
);

export default router;
