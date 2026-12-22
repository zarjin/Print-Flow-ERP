import { prisma } from "../config/db";
import { sendEmail } from "../config/mailer";
import type { NotificationType, UserRole, WorkflowStage } from "../generated/prisma/enums";
import { workflowUpdateEmail } from "../templates/email/workflow";
import { STAGE_LABELS } from "../utils/workflow";
import { eventHub } from "./events";

interface CreateNotificationInput {
  userIds: string[];
  orderId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  dedupeKeyPrefix?: string;
}

export async function createNotifications(input: CreateNotificationInput) {
  const uniqueIds = [...new Set(input.userIds.filter(Boolean))];
  if (!uniqueIds.length) return;

  for (const userId of uniqueIds) {
    const dedupeKey = input.dedupeKeyPrefix
      ? `${input.dedupeKeyPrefix}:${userId}`
      : undefined;
    try {
      const created = await prisma.notification.create({
        data: {
          userId,
          orderId: input.orderId ?? null,
          type: input.type,
          title: input.title,
          message: input.message,
          dedupeKey,
        },
      });
      eventHub.broadcast({
        type: "notification.created",
        targetUserIds: [userId],
        payload: {
          id: created.id,
          type: created.type,
          title: created.title,
          message: created.message,
          orderId: created.orderId,
        },
      });
    } catch {
      // Ignore duplicate dedupeKey conflicts safely
    }
  }
}

export async function getUserIdsByRoles(roles: UserRole[]): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: { role: { in: roles }, isActive: true },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

export async function sendWorkflowEmailSafe(params: {
  recipientEmail?: string | null;
  recipientName?: string | null;
  trackingId: string;
  orderTitle: string;
  stage: WorkflowStage;
  statusLabel: string;
  note?: string;
}) {
  if (!params.recipientEmail) return;
  try {
    const mail = workflowUpdateEmail({
      recipientName: params.recipientName || "Team Member",
      trackingId: params.trackingId,
      orderTitle: params.orderTitle,
      stageLabel: STAGE_LABELS[params.stage],
      statusLabel: params.statusLabel,
      note: params.note,
    });
    await sendEmail(params.recipientEmail, mail.subject, mail.html, mail.text);
  } catch {
    // Email failures never block workflow mutations
  }
}

/**
 * Automated scanner creating deduplicated daily notifications for delayed orders.
 */
export async function scanAndNotifyDelayedOrders(): Promise<number> {
  const now = new Date();
  const dayKey = now.toISOString().slice(0, 10);

  const delayedOrders = await prisma.order.findMany({
    where: {
      isArchived: false,
      status: { in: ["ACTIVE", "ON_HOLD"] },
      currentStage: { not: "DELIVERED" },
      dueDate: { lt: now },
    },
    select: {
      id: true,
      trackingId: true,
      title: true,
      currentStage: true,
      assignedToId: true,
      dueDate: true,
    },
  });

  if (!delayedOrders.length) return 0;

  const managers = await getUserIdsByRoles(["ADMIN", "MANAGER"]);
  for (const order of delayedOrders) {
    const recipients = [...managers];
    if (order.assignedToId) recipients.push(order.assignedToId);
    await createNotifications({
      userIds: recipients,
      orderId: order.id,
      type: "ORDER_DELAYED",
      title: `Order delayed: ${order.trackingId}`,
      message: `"${order.title}" is overdue in ${STAGE_LABELS[order.currentStage]}.`,
      dedupeKeyPrefix: `delayed:${order.id}:${dayKey}`,
    });
  }

  return delayedOrders.length;
}
