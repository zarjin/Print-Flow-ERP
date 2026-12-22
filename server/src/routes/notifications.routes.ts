import { Router } from "express";
import { prisma } from "../config/db";
import { requireAuth, requireRoles } from "../middleware/auth";
import { scanAndNotifyDelayedOrders } from "../services/notifications";
import { sendSuccess } from "../utils/apiResponse";

const router = Router();

router.get("/", requireAuth, async (req, res) => {
  const unreadOnly = req.query.unreadOnly === "true";
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));

  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: {
        userId: req.user!.id,
        ...(unreadOnly ? { isRead: false } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        order: { select: { id: true, trackingId: true, title: true } },
      },
    }),
    prisma.notification.count({
      where: { userId: req.user!.id, isRead: false },
    }),
  ]);

  return sendSuccess(res, { items, unreadCount });
});

router.patch("/read-all", requireAuth, async (req, res) => {
  await prisma.notification.updateMany({
    where: { userId: req.user!.id, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  return sendSuccess(res, { updated: true }, { message: "All notifications marked as read." });
});

router.patch("/:id/read", requireAuth, async (req, res) => {
  const id = String(req.params.id);
  await prisma.notification.updateMany({
    where: { id, userId: req.user!.id },
    data: { isRead: true, readAt: new Date() },
  });
  return sendSuccess(res, { updated: true });
});

router.post(
  "/scan-delayed",
  requireAuth,
  requireRoles("ADMIN", "MANAGER"),
  async (_req, res) => {
    const count = await scanAndNotifyDelayedOrders();
    return sendSuccess(
      res,
      { delayedOrdersScanned: count },
      { message: `Delayed order check completed (${count} overdue).` },
    );
  },
);

export default router;
