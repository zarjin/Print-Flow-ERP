import { prisma } from "../config/db";
import type { Prisma } from "../generated/prisma/client";
import type {
  OrderPriority,
  OrderStatus,
  PaymentStatus,
  PrintType,
  StageStatus,
  UserRole,
  WorkflowStage,
} from "../generated/prisma/enums";
import { AppError } from "../utils/apiResponse";
import { roundMoney, toNumber } from "../utils/decimal";
import { generateTrackingId } from "../utils/tracking";
import {
  STAGE_DESCRIPTIONS,
  STAGE_LABELS,
  STAGE_SHORT_LABELS,
  WORKFLOW_STAGES,
  calculateProgressPercent,
  describeAllowedActions,
  getInitialNextStageStatus,
  getStageIndex,
  isOrderDelayed,
  validateStageTransition,
} from "../utils/workflow";
import { eventHub } from "./events";
import {
  createNotifications,
  getUserIdsByRoles,
  sendWorkflowEmailSafe,
} from "./notifications";

export const ORDER_DETAIL_INCLUDE = {
  customer: {
    select: {
      id: true,
      code: true,
      name: true,
      companyName: true,
      email: true,
      phone: true,
      address: true,
      city: true,
      userId: true,
    },
  },
  assignedTo: { select: { id: true, name: true, email: true, role: true, department: true } },
  createdBy: { select: { id: true, name: true, email: true, role: true } },
  items: {
    include: {
      inventoryItem: {
        select: { id: true, sku: true, name: true, unit: true, quantityOnHand: true },
      },
    },
    orderBy: { createdAt: "asc" as const },
  },
  stages: {
    include: {
      assignedTo: { select: { id: true, name: true, email: true, role: true, department: true } },
      completedBy: { select: { id: true, name: true, email: true, role: true } },
    },
    orderBy: { sequence: "asc" as const },
  },
  workflowHistory: {
    include: {
      performedBy: { select: { id: true, name: true, email: true, role: true } },
    },
    orderBy: { createdAt: "desc" as const },
  },
  comments: {
    include: {
      author: { select: { id: true, name: true, email: true, role: true } },
    },
    orderBy: { createdAt: "asc" as const },
  },
  attachments: {
    include: {
      uploadedBy: { select: { id: true, name: true, email: true, role: true } },
    },
    orderBy: { createdAt: "desc" as const },
  },
  payments: {
    include: {
      recordedBy: { select: { id: true, name: true, role: true } },
    },
    orderBy: { paidAt: "desc" as const },
  },
} satisfies Prisma.OrderInclude;

export type OrderWithDetails = Prisma.OrderGetPayload<{
  include: typeof ORDER_DETAIL_INCLUDE;
}>;

export function serializeOrderSummary(order: any) {
  const delayed = isOrderDelayed({
    dueDate: order.dueDate,
    status: order.status,
    currentStage: order.currentStage,
  });

  return {
    id: order.id,
    trackingId: order.trackingId,
    title: order.title,
    description: order.description,
    printType: order.printType,
    quantity: order.quantity,
    widthMm: order.widthMm !== null ? toNumber(order.widthMm) : null,
    heightMm: order.heightMm !== null ? toNumber(order.heightMm) : null,
    substrate: order.substrate,
    colorMode: order.colorMode,
    finishingSpec: order.finishingSpec,
    priority: order.priority,
    currentStage: order.currentStage,
    currentStageLabel: STAGE_LABELS[order.currentStage as WorkflowStage],
    progressPercent: order.progressPercent,
    status: order.status,
    isDelayed: delayed,
    dueDate: order.dueDate,
    startedAt: order.startedAt,
    completedAt: order.completedAt,
    deliveredAt: order.deliveredAt,
    subtotal: toNumber(order.subtotal),
    discount: toNumber(order.discount),
    tax: toNumber(order.tax),
    totalAmount: toNumber(order.totalAmount),
    amountPaid: toNumber(order.amountPaid),
    balanceDue: roundMoney(Math.max(0, toNumber(order.totalAmount) - toNumber(order.amountPaid))),
    paymentStatus: order.paymentStatus,
    inventoryConsumed: order.inventoryConsumed,
    isArchived: order.isArchived,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    customer: order.customer,
    assignedTo: order.assignedTo ?? null,
    createdBy: order.createdBy ?? null,
    currentStageStatus:
      order.stages?.find((s: any) => s.stage === order.currentStage)?.status ?? null,
  };
}

export function serializeOrderDetail(order: OrderWithDetails, viewerRole: UserRole) {
  const base = serializeOrderSummary(order);
  const filteredComments =
    viewerRole === "CUSTOMER"
      ? order.comments.filter((c) => !c.isInternal)
      : order.comments;

  return {
    ...base,
    items: order.items.map((item) => ({
      ...item,
      quantity: toNumber(item.quantity),
      unitPrice: toNumber(item.unitPrice),
      materialQty: toNumber(item.materialQty),
      lineTotal: toNumber(item.lineTotal),
      inventoryItem: item.inventoryItem
        ? {
            ...item.inventoryItem,
            quantityOnHand: toNumber(item.inventoryItem.quantityOnHand),
          }
        : null,
    })),
    stages: order.stages.map((stage) => ({
      ...stage,
      label: STAGE_LABELS[stage.stage],
      shortLabel: STAGE_SHORT_LABELS[stage.stage],
      description: STAGE_DESCRIPTIONS[stage.stage],
    })),
    workflowHistory: order.workflowHistory.map((h) => ({
      ...h,
      stageLabel: STAGE_LABELS[h.stage],
      fromStageLabel: h.fromStage ? STAGE_LABELS[h.fromStage] : null,
      toStageLabel: h.toStage ? STAGE_LABELS[h.toStage] : null,
    })),
    comments: filteredComments.map((c) => ({
      ...c,
      stageLabel: c.stage ? STAGE_LABELS[c.stage] : null,
    })),
    attachments: order.attachments.map((a) => ({
      ...a,
      stageLabel: a.stage ? STAGE_LABELS[a.stage] : null,
      downloadUrl:
        a.storageProvider === "local"
          ? `/api/v1/orders/${order.id}/attachments/${a.id}/download`
          : a.url,
    })),
    payments: order.payments.map((p) => ({
      ...p,
      amount: toNumber(p.amount),
    })),
    allowedActions: describeAllowedActions(order.currentStage, order.status, viewerRole),
  };
}

export async function recomputeOrderPaymentsTx(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<{ amountPaid: number; paymentStatus: PaymentStatus }> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: { totalAmount: true },
  });
  if (!order) {
    throw new AppError(404, "Order not found.", "NOT_FOUND");
  }

  const completed = await tx.payment.aggregate({
    where: { orderId, status: "COMPLETED" },
    _sum: { amount: true },
  });
  const refundedCount = await tx.payment.count({
    where: { orderId, status: "REFUNDED" },
  });

  const amountPaid = roundMoney(toNumber(completed._sum.amount));
  const totalAmount = roundMoney(toNumber(order.totalAmount));

  let paymentStatus: PaymentStatus = "UNPAID";
  if (amountPaid <= 0 && refundedCount > 0) {
    paymentStatus = "REFUNDED";
  } else if (totalAmount > 0 && amountPaid >= totalAmount) {
    paymentStatus = "PAID";
  } else if (amountPaid > 0) {
    paymentStatus = "PARTIAL";
  }

  await tx.order.update({
    where: { id: orderId },
    data: { amountPaid, paymentStatus },
  });

  return { amountPaid, paymentStatus };
}

export interface CreateOrderItemInput {
  inventoryItemId?: string | null;
  name: string;
  description?: string | null;
  quantity: number;
  unitPrice: number;
  materialQty?: number;
}

export interface CreateOrderInput {
  customerId: string;
  title: string;
  description?: string | null;
  printType?: PrintType;
  quantity?: number;
  widthMm?: number | null;
  heightMm?: number | null;
  substrate?: string | null;
  colorMode?: string | null;
  finishingSpec?: string | null;
  priority?: OrderPriority;
  dueDate?: Date | null;
  discount?: number;
  tax?: number;
  assignedToId?: string | null;
  items?: CreateOrderItemInput[];
  subtotalOverride?: number;
  createdById: string;
}

export async function createOrderWithWorkflow(input: CreateOrderInput) {
  const created = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!customer) {
      throw new AppError(404, "Selected customer was not found.", "CUSTOMER_NOT_FOUND");
    }

    if (input.assignedToId) {
      const assignee = await tx.user.findUnique({
        where: { id: input.assignedToId, isActive: true },
      });
      if (!assignee) {
        throw new AppError(404, "Assigned employee was not found or inactive.", "USER_NOT_FOUND");
      }
    }

    const trackingId = await generateTrackingId(tx);
    const items = input.items ?? [];

    let subtotal = 0;
    const preparedItems = items.map((item) => {
      const lineTotal = roundMoney(item.quantity * item.unitPrice);
      subtotal += lineTotal;
      return {
        inventoryItemId: item.inventoryItemId || null,
        name: item.name,
        description: item.description || null,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        materialQty: item.materialQty ?? 0,
        lineTotal,
      };
    });

    if (preparedItems.length === 0 && input.subtotalOverride !== undefined) {
      subtotal = roundMoney(input.subtotalOverride);
    }

    const discount = roundMoney(Math.max(0, input.discount ?? 0));
    const tax = roundMoney(Math.max(0, input.tax ?? 0));
    const totalAmount = roundMoney(Math.max(0, subtotal - discount + tax));
    const now = new Date();

    const order = await tx.order.create({
      data: {
        trackingId,
        customerId: input.customerId,
        title: input.title,
        description: input.description ?? null,
        printType: input.printType ?? "DIGITAL",
        quantity: input.quantity ?? 1,
        widthMm: input.widthMm ?? null,
        heightMm: input.heightMm ?? null,
        substrate: input.substrate ?? null,
        colorMode: input.colorMode ?? null,
        finishingSpec: input.finishingSpec ?? null,
        priority: input.priority ?? "NORMAL",
        currentStage: "ORDER_CREATED",
        progressPercent: 0,
        status: "ACTIVE",
        dueDate: input.dueDate ?? null,
        startedAt: now,
        subtotal,
        discount,
        tax,
        totalAmount,
        assignedToId: input.assignedToId ?? null,
        createdById: input.createdById,
        items: preparedItems.length ? { create: preparedItems } : undefined,
      },
    });

    // Auto-create all 11 workflow stages atomically
    await tx.orderStage.createMany({
      data: WORKFLOW_STAGES.map((stage, index) => ({
        orderId: order.id,
        stage,
        sequence: index + 1,
        status: stage === "ORDER_CREATED" ? "IN_PROGRESS" : "PENDING",
        assignedToId: stage === "ORDER_CREATED" ? input.assignedToId ?? input.createdById : null,
        startedAt: stage === "ORDER_CREATED" ? now : null,
      })),
    });

    await tx.workflowHistory.create({
      data: {
        orderId: order.id,
        stage: "ORDER_CREATED",
        fromStage: null,
        toStage: "ORDER_CREATED",
        fromStatus: null,
        toStatus: "IN_PROGRESS",
        action: "ORDER_CREATED",
        note: `Order ${trackingId} created and initialized with 11 printing workflow stages.`,
        performedById: input.createdById,
      },
    });

    return tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: ORDER_DETAIL_INCLUDE,
    });
  });

  // Notify managers + assignee asynchronously
  const managerIds = await getUserIdsByRoles(["ADMIN", "MANAGER"]);
  const notifyIds = [...managerIds];
  if (created.assignedToId) notifyIds.push(created.assignedToId);
  if (created.customer.userId) notifyIds.push(created.customer.userId);

  await createNotifications({
    userIds: notifyIds,
    orderId: created.id,
    type: "ORDER_CREATED",
    title: `New order ${created.trackingId}`,
    message: `"${created.title}" created for ${created.customer.name}.`,
  });

  eventHub.broadcast({
    type: "order.created",
    customerId: created.customerId,
    payload: {
      orderId: created.id,
      trackingId: created.trackingId,
      currentStage: created.currentStage,
      progressPercent: created.progressPercent,
    },
  });

  return created;
}

export interface TransitionStageInput {
  orderId: string;
  targetStage: WorkflowStage;
  status: StageStatus;
  note?: string;
  assignedToId?: string | null;
  actor: { id: string; name: string; role: UserRole; customerId: string | null };
}

export async function transitionOrderStage(input: TransitionStageInput) {
  let consumedLowStockItems: Array<{ id: string; name: string; sku: string; qty: number }> = [];
  let actionType = "STAGE_UPDATED";

  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: input.orderId },
      include: {
        customer: { select: { id: true, name: true, email: true, userId: true } },
        items: { include: { inventoryItem: true } },
        stages: { orderBy: { sequence: "asc" } },
      },
    });

    if (!order) {
      throw new AppError(404, "Order not found.", "NOT_FOUND");
    }

    if (input.actor.role === "CUSTOMER" && order.customerId !== input.actor.customerId) {
      throw new AppError(403, "You can only update your own orders.", "FORBIDDEN");
    }

    const currentStageRow = order.stages.find((s) => s.stage === order.currentStage);
    if (!currentStageRow) {
      throw new AppError(500, "Order workflow stages are corrupted.", "WORKFLOW_INTEGRITY_ERROR");
    }

    const validation = validateStageTransition({
      currentStage: order.currentStage,
      targetStage: input.targetStage,
      currentStageStatus: currentStageRow.status,
      newStatus: input.status,
      userRole: input.actor.role,
      orderStatus: order.status,
      note: input.note,
    });

    const now = new Date();
    let newCurrentStage: WorkflowStage = order.currentStage;
    let newOrderStatus: OrderStatus = order.status;
    let completedAt: Date | null = order.completedAt;
    let deliveredAt: Date | null = order.deliveredAt;
    let inventoryConsumed = order.inventoryConsumed;

    if (validation.mode === "UPDATE_CURRENT") {
      actionType = input.status === "BLOCKED" ? "STAGE_BLOCKED" : "STAGE_UPDATED";
      await tx.orderStage.update({
        where: { id: currentStageRow.id },
        data: {
          status: input.status,
          startedAt: currentStageRow.startedAt ?? now,
          notes: input.note?.trim() || currentStageRow.notes,
          ...(input.assignedToId !== undefined ? { assignedToId: input.assignedToId } : {}),
        },
      });

      await tx.workflowHistory.create({
        data: {
          orderId: order.id,
          stage: order.currentStage,
          fromStage: order.currentStage,
          toStage: order.currentStage,
          fromStatus: currentStageRow.status,
          toStatus: input.status,
          action: actionType,
          note: input.note?.trim() || null,
          performedById: input.actor.id,
        },
      });
    } else if (validation.mode === "COMPLETE_AND_ADVANCE") {
      actionType = input.status === "SKIPPED" ? "STAGE_SKIPPED" : "STAGE_COMPLETED";
      await tx.orderStage.update({
        where: { id: currentStageRow.id },
        data: {
          status: input.status,
          startedAt: currentStageRow.startedAt ?? now,
          completedAt: now,
          completedById: input.actor.id,
          notes: input.note?.trim() || currentStageRow.notes,
        },
      });

      if (validation.nextStage) {
        newCurrentStage = validation.nextStage;
        const nextRow = order.stages.find((s) => s.stage === validation.nextStage)!;
        const nextInitialStatus = getInitialNextStageStatus(validation.nextStage);

        await tx.orderStage.update({
          where: { id: nextRow.id },
          data: {
            status: nextInitialStatus,
            startedAt: nextRow.startedAt ?? now,
            completedAt: null,
            completedById: null,
            ...(input.assignedToId !== undefined ? { assignedToId: input.assignedToId } : {}),
          },
        });

        // Workflow automation: auto-consume linked inventory stock upon entering PRINTING
        if (validation.nextStage === "PRINTING" && !order.inventoryConsumed) {
          for (const item of order.items) {
            if (!item.inventoryItemId || !item.inventoryItem) continue;
            const consumeQty = toNumber(item.materialQty) || toNumber(item.quantity);
            if (consumeQty <= 0) continue;

            const currentStock = toNumber(item.inventoryItem.quantityOnHand);
            if (currentStock < consumeQty) {
              throw new AppError(
                409,
                `Insufficient inventory for "${item.inventoryItem.name}" (${item.inventoryItem.sku}). Available: ${currentStock} ${item.inventoryItem.unit}, Required: ${consumeQty} ${item.inventoryItem.unit}.`,
                "INSUFFICIENT_INVENTORY",
              );
            }

            const newStock = roundMoney(currentStock - consumeQty);
            await tx.inventoryItem.update({
              where: { id: item.inventoryItemId },
              data: { quantityOnHand: newStock },
            });

            await tx.inventoryMovement.create({
              data: {
                itemId: item.inventoryItemId,
                orderId: order.id,
                type: "CONSUME",
                quantity: consumeQty,
                note: `Auto-consumed when ${order.trackingId} entered Printing stage`,
                performedById: input.actor.id,
              },
            });

            if (newStock <= toNumber(item.inventoryItem.reorderLevel)) {
              consumedLowStockItems.push({
                id: item.inventoryItem.id,
                name: item.inventoryItem.name,
                sku: item.inventoryItem.sku,
                qty: newStock,
              });
            }
          }
          inventoryConsumed = true;
        }

        await tx.workflowHistory.create({
          data: {
            orderId: order.id,
            stage: order.currentStage,
            fromStage: order.currentStage,
            toStage: validation.nextStage,
            fromStatus: currentStageRow.status,
            toStatus: input.status,
            action: actionType,
            note:
              input.note?.trim() ||
              `${STAGE_LABELS[order.currentStage]} completed → moved to ${STAGE_LABELS[validation.nextStage]}.`,
            performedById: input.actor.id,
          },
        });
      } else {
        // Completed final stage: DELIVERED
        newOrderStatus = "COMPLETED";
        completedAt = now;
        deliveredAt = now;

        await tx.workflowHistory.create({
          data: {
            orderId: order.id,
            stage: "DELIVERED",
            fromStage: "DELIVERED",
            toStage: "DELIVERED",
            fromStatus: currentStageRow.status,
            toStatus: "COMPLETED",
            action: "ORDER_DELIVERED",
            note: input.note?.trim() || "Order delivered and finalized.",
            performedById: input.actor.id,
          },
        });
      }
    } else if (validation.mode === "REWORK") {
      actionType = "REWORK_REQUESTED";
      const reworkIndex = getStageIndex(input.targetStage);
      const currentIndex = getStageIndex(order.currentStage);

      // Reset rework target to IN_PROGRESS and stages strictly after it (up to current) to PENDING
      for (const stageRow of order.stages) {
        const idx = getStageIndex(stageRow.stage);
        if (idx === reworkIndex) {
          await tx.orderStage.update({
            where: { id: stageRow.id },
            data: {
              status: "IN_PROGRESS",
              completedAt: null,
              completedById: null,
              startedAt: now,
              notes: input.note?.trim() || stageRow.notes,
              ...(input.assignedToId !== undefined ? { assignedToId: input.assignedToId } : {}),
            },
          });
        } else if (idx > reworkIndex && idx <= currentIndex) {
          await tx.orderStage.update({
            where: { id: stageRow.id },
            data: {
              status: "PENDING",
              completedAt: null,
              completedById: null,
            },
          });
        }
      }

      newCurrentStage = input.targetStage;

      await tx.workflowHistory.create({
        data: {
          orderId: order.id,
          stage: order.currentStage,
          fromStage: order.currentStage,
          toStage: input.targetStage,
          fromStatus: currentStageRow.status,
          toStatus: "IN_PROGRESS",
          action: "REWORK_REQUESTED",
          note: input.note?.trim() || null,
          performedById: input.actor.id,
        },
      });
    }

    const refreshedStages = await tx.orderStage.findMany({
      where: { orderId: order.id },
      select: { status: true },
    });
    const progressPercent = calculateProgressPercent(refreshedStages);

    await tx.order.update({
      where: { id: order.id },
      data: {
        currentStage: newCurrentStage,
        progressPercent,
        status: newOrderStatus,
        completedAt,
        deliveredAt,
        inventoryConsumed,
      },
    });

    return tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: ORDER_DETAIL_INCLUDE,
    });
  });

  // Post-commit notifications & realtime broadcast
  const managerIds = await getUserIdsByRoles(["ADMIN", "MANAGER"]);
  const recipients = new Set<string>(managerIds);
  if (updated.assignedToId) recipients.add(updated.assignedToId);
  if (updated.customer.userId) recipients.add(updated.customer.userId);
  recipients.delete(input.actor.id);

  let notificationType:
    | "STAGE_UPDATED"
    | "APPROVAL_REQUIRED"
    | "REWORK_REQUIRED" = "STAGE_UPDATED";
  let title = `${updated.trackingId}: ${STAGE_LABELS[updated.currentStage]}`;
  let message = `${input.actor.name} updated "${updated.title}" to ${STAGE_LABELS[updated.currentStage]} (${updated.progressPercent}%).`;

  if (actionType === "REWORK_REQUESTED") {
    notificationType = "REWORK_REQUIRED";
    title = `Rework required: ${updated.trackingId}`;
    message = `${input.actor.name} sent "${updated.title}" back to ${STAGE_LABELS[updated.currentStage]}: ${input.note}`;
  } else if (updated.currentStage === "DESIGN_APPROVAL" && actionType === "STAGE_COMPLETED") {
    notificationType = "APPROVAL_REQUIRED";
    title = `Approval required: ${updated.trackingId}`;
    message = `Design proof for "${updated.title}" is awaiting approval.`;
  }

  await createNotifications({
    userIds: [...recipients],
    orderId: updated.id,
    type: notificationType,
    title,
    message,
  });

  for (const low of consumedLowStockItems) {
    await createNotifications({
      userIds: managerIds,
      orderId: updated.id,
      type: "LOW_STOCK",
      title: `Low stock alert: ${low.name}`,
      message: `${low.sku} dropped to ${low.qty} remaining after auto-consumption on ${updated.trackingId}.`,
    });
    eventHub.broadcast({
      type: "inventory.updated",
      payload: { itemId: low.id, sku: low.sku, quantityOnHand: low.qty },
    });
  }

  // Non-blocking customer email notification for major stage changes
  if (
    ["STAGE_COMPLETED", "ORDER_DELIVERED", "REWORK_REQUESTED"].includes(actionType) &&
    updated.customer.email
  ) {
    void sendWorkflowEmailSafe({
      recipientEmail: updated.customer.email,
      recipientName: updated.customer.name,
      trackingId: updated.trackingId,
      orderTitle: updated.title,
      stage: updated.currentStage,
      statusLabel: updated.status === "COMPLETED" ? "Delivered" : `${updated.progressPercent}% Complete`,
      note: input.note,
    });
  }

  eventHub.broadcast({
    type: "workflow.updated",
    customerId: updated.customerId,
    payload: {
      orderId: updated.id,
      trackingId: updated.trackingId,
      currentStage: updated.currentStage,
      currentStageLabel: STAGE_LABELS[updated.currentStage],
      progressPercent: updated.progressPercent,
      status: updated.status,
      action: actionType,
    },
  });

  return updated;
}

export async function assignOrderStage(params: {
  orderId: string;
  stage: WorkflowStage;
  assignedToId: string | null;
  dueAt?: Date | null;
  notes?: string | null;
  actor: { id: string; name: string; role: UserRole };
}) {
  if (!["ADMIN", "MANAGER", "SALES"].includes(params.actor.role)) {
    throw new AppError(403, "Only Admin, Manager, or Sales can assign stage owners.", "FORBIDDEN");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const stageRow = await tx.orderStage.findUnique({
      where: { orderId_stage: { orderId: params.orderId, stage: params.stage } },
    });
    if (!stageRow) {
      throw new AppError(404, "Order stage not found.", "NOT_FOUND");
    }

    let assigneeName = "Unassigned";
    if (params.assignedToId) {
      const user = await tx.user.findUnique({
        where: { id: params.assignedToId, isActive: true },
        select: { id: true, name: true },
      });
      if (!user) {
        throw new AppError(404, "Employee not found or inactive.", "USER_NOT_FOUND");
      }
      assigneeName = user.name;
    }

    await tx.orderStage.update({
      where: { id: stageRow.id },
      data: {
        assignedToId: params.assignedToId,
        ...(params.dueAt !== undefined ? { dueAt: params.dueAt } : {}),
        ...(params.notes !== undefined ? { notes: params.notes } : {}),
      },
    });

    await tx.workflowHistory.create({
      data: {
        orderId: params.orderId,
        stage: params.stage,
        fromStage: params.stage,
        toStage: params.stage,
        fromStatus: stageRow.status,
        toStatus: stageRow.status,
        action: "STAGE_ASSIGNED",
        note: `Assigned ${STAGE_LABELS[params.stage]} to ${assigneeName}.`,
        performedById: params.actor.id,
      },
    });

    return tx.order.findUniqueOrThrow({
      where: { id: params.orderId },
      include: ORDER_DETAIL_INCLUDE,
    });
  });

  if (params.assignedToId && params.assignedToId !== params.actor.id) {
    await createNotifications({
      userIds: [params.assignedToId],
      orderId: updated.id,
      type: "STAGE_ASSIGNED",
      title: `Assigned: ${updated.trackingId} (${STAGE_LABELS[params.stage]})`,
      message: `${params.actor.name} assigned you to ${STAGE_LABELS[params.stage]} on "${updated.title}".`,
    });
  }

  eventHub.broadcast({
    type: "workflow.updated",
    customerId: updated.customerId,
    payload: {
      orderId: updated.id,
      trackingId: updated.trackingId,
      stage: params.stage,
      action: "STAGE_ASSIGNED",
    },
  });

  return updated;
}
