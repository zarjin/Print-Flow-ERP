import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { requireAuth, requireRoles } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { eventHub } from "../services/events";
import { createNotifications, getUserIdsByRoles } from "../services/notifications";
import { recomputeOrderPaymentsTx } from "../services/workflow.service";
import { AppError, buildPaginationMeta, parsePagination, sendSuccess } from "../utils/apiResponse";
import { toNumber } from "../utils/decimal";
import { STAFF_ROLES } from "../utils/workflow";

const router = Router();

const createPaymentSchema = z.object({
  orderId: z.string().trim().min(1),
  amount: z.number().positive("Payment amount must be greater than zero."),
  method: z.enum(["CASH", "BANK_TRANSFER", "CARD", "MOBILE_BANKING", "CHECK", "OTHER"]).default("CASH"),
  status: z.enum(["PENDING", "COMPLETED", "REFUNDED"]).default("COMPLETED"),
  reference: z.string().trim().max(120).optional().nullable(),
  paidAt: z.string().datetime().optional(),
  note: z.string().trim().max(500).optional().nullable(),
});

const updateStatusSchema = z.object({
  status: z.enum(["PENDING", "COMPLETED", "REFUNDED"]),
  note: z.string().trim().max(500).optional(),
});

router.get("/", requireAuth, requireRoles(...STAFF_ROLES), async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
  const orderId = String(req.query.orderId ?? "").trim();
  const method = String(req.query.method ?? "").trim();
  const search = String(req.query.search ?? "").trim();

  const where: any = {};
  if (orderId) where.orderId = orderId;
  if (method) where.method = method;
  if (search) {
    where.OR = [
      { reference: { contains: search, mode: "insensitive" } },
      { order: { trackingId: { contains: search, mode: "insensitive" } } },
      { order: { title: { contains: search, mode: "insensitive" } } },
      { customer: { name: { contains: search, mode: "insensitive" } } },
    ];
  }

  const [payments, total, summaryAgg] = await Promise.all([
    prisma.payment.findMany({
      where,
      skip,
      take: limit,
      orderBy: { paidAt: "desc" },
      include: {
        order: { select: { id: true, trackingId: true, title: true, totalAmount: true, paymentStatus: true } },
        customer: { select: { id: true, code: true, name: true, companyName: true } },
        recordedBy: { select: { id: true, name: true, role: true } },
      },
    }),
    prisma.payment.count({ where }),
    prisma.payment.aggregate({
      where: { status: "COMPLETED" },
      _sum: { amount: true },
    }),
  ]);

  return sendSuccess(
    res,
    {
      items: payments.map((p) => ({
        ...p,
        amount: toNumber(p.amount),
        order: {
          ...p.order,
          totalAmount: toNumber(p.order.totalAmount),
        },
      })),
      totalCollected: toNumber(summaryAgg._sum.amount),
    },
    { meta: buildPaginationMeta(page, limit, total) },
  );
});

router.post(
  "/",
  requireAuth,
  requireRoles("ADMIN", "MANAGER", "SALES"),
  validateBody(createPaymentSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof createPaymentSchema>;

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: body.orderId },
        select: { id: true, trackingId: true, title: true, customerId: true },
      });
      if (!order) {
        throw new AppError(404, "Order not found.", "NOT_FOUND");
      }

      const payment = await tx.payment.create({
        data: {
          orderId: order.id,
          customerId: order.customerId,
          amount: body.amount,
          method: body.method,
          status: body.status,
          reference: body.reference || null,
          paidAt: body.paidAt ? new Date(body.paidAt) : new Date(),
          note: body.note || null,
          recordedById: req.user!.id,
        },
        include: {
          order: { select: { id: true, trackingId: true, title: true } },
          customer: { select: { id: true, name: true } },
          recordedBy: { select: { id: true, name: true, role: true } },
        },
      });

      const orderPayment = await recomputeOrderPaymentsTx(tx, order.id);
      return { payment, orderPayment };
    });

    const managers = await getUserIdsByRoles(["ADMIN", "MANAGER"]);
    await createNotifications({
      userIds: managers.filter((id) => id !== req.user!.id),
      orderId: body.orderId,
      type: "PAYMENT_RECORDED",
      title: `Payment recorded: ${result.payment.order.trackingId}`,
      message: `${req.user!.name} recorded ${toNumber(result.payment.amount)} (${result.payment.method}) on ${result.payment.order.trackingId}.`,
    });

    eventHub.broadcast({
      type: "payment.recorded",
      customerId: result.payment.customerId,
      payload: {
        orderId: body.orderId,
        trackingId: result.payment.order.trackingId,
        amountPaid: result.orderPayment.amountPaid,
        paymentStatus: result.orderPayment.paymentStatus,
      },
    });

    return sendSuccess(
      res,
      {
        payment: { ...result.payment, amount: toNumber(result.payment.amount) },
        orderPayment: result.orderPayment,
      },
      { status: 201, message: "Payment recorded." },
    );
  },
);

router.patch(
  "/:id/status",
  requireAuth,
  requireRoles("ADMIN", "MANAGER"),
  validateBody(updateStatusSchema),
  async (req, res) => {
    const id = String(req.params.id);
    const body = req.body as z.infer<typeof updateStatusSchema>;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.payment.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, "Payment not found.", "NOT_FOUND");

      const payment = await tx.payment.update({
        where: { id },
        data: {
          status: body.status,
          ...(body.note ? { note: body.note } : {}),
        },
      });

      const orderPayment = await recomputeOrderPaymentsTx(tx, existing.orderId);
      return { payment, orderPayment };
    });

    eventHub.broadcast({
      type: "payment.recorded",
      customerId: result.payment.customerId,
      payload: {
        orderId: result.payment.orderId,
        amountPaid: result.orderPayment.amountPaid,
        paymentStatus: result.orderPayment.paymentStatus,
      },
    });

    return sendSuccess(
      res,
      {
        payment: { ...result.payment, amount: toNumber(result.payment.amount) },
        orderPayment: result.orderPayment,
      },
      { message: "Payment status updated." },
    );
  },
);

export default router;
