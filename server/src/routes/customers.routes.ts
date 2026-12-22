import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { requireAuth, requireRoles } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { AppError, buildPaginationMeta, parsePagination, sendSuccess } from "../utils/apiResponse";
import { toNumber } from "../utils/decimal";
import { generateCustomerCode } from "../utils/tracking";
import { STAFF_ROLES } from "../utils/workflow";

const router = Router();

const createCustomerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  companyName: z.string().trim().max(120).optional().nullable(),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")).nullable(),
  phone: z.string().trim().min(4).max(30),
  address: z.string().trim().max(300).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  taxId: z.string().trim().max(60).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const updateCustomerSchema = createCustomerSchema.partial().extend({
  isActive: z.boolean().optional(),
});

router.get("/", requireAuth, requireRoles(...STAFF_ROLES), async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
  const search = String(req.query.search ?? "").trim();

  const where: any = {};
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { companyName: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { phone: { contains: search, mode: "insensitive" } },
      { code: { contains: search, mode: "insensitive" } },
    ];
  }

  const [customers, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { orders: true, payments: true } },
        orders: {
          select: { totalAmount: true, amountPaid: true },
          where: { isArchived: false, status: { not: "CANCELLED" } },
        },
      },
    }),
    prisma.customer.count({ where }),
  ]);

  const data = customers.map((c) => {
    const totalBilled = c.orders.reduce((sum, o) => sum + toNumber(o.totalAmount), 0);
    const totalPaid = c.orders.reduce((sum, o) => sum + toNumber(o.amountPaid), 0);
    const { orders: _orders, ...rest } = c;
    return {
      ...rest,
      totalBilled,
      totalPaid,
      balanceDue: Math.max(0, totalBilled - totalPaid),
    };
  });

  return sendSuccess(res, data, { meta: buildPaginationMeta(page, limit, total) });
});

router.get("/:id", requireAuth, requireRoles(...STAFF_ROLES), async (req, res) => {
  const id = String(req.params.id);
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      orders: {
        where: { isArchived: false },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          trackingId: true,
          title: true,
          currentStage: true,
          progressPercent: true,
          status: true,
          totalAmount: true,
          amountPaid: true,
          paymentStatus: true,
          dueDate: true,
          createdAt: true,
        },
      },
      _count: { select: { orders: true, payments: true } },
    },
  });

  if (!customer) {
    throw new AppError(404, "Customer not found.", "NOT_FOUND");
  }

  return sendSuccess(res, {
    ...customer,
    orders: customer.orders.map((o) => ({
      ...o,
      totalAmount: toNumber(o.totalAmount),
      amountPaid: toNumber(o.amountPaid),
    })),
  });
});

router.post(
  "/",
  requireAuth,
  requireRoles("ADMIN", "MANAGER", "SALES"),
  validateBody(createCustomerSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof createCustomerSchema>;
    const created = await prisma.$transaction(async (tx) => {
      const code = await generateCustomerCode(tx);
      return tx.customer.create({
        data: {
          code,
          name: body.name,
          companyName: body.companyName || null,
          email: body.email || null,
          phone: body.phone,
          address: body.address || null,
          city: body.city || null,
          taxId: body.taxId || null,
          notes: body.notes || null,
        },
      });
    });

    return sendSuccess(res, created, { status: 201, message: "Customer created." });
  },
);

router.patch(
  "/:id",
  requireAuth,
  requireRoles("ADMIN", "MANAGER", "SALES"),
  validateBody(updateCustomerSchema),
  async (req, res) => {
    const id = String(req.params.id);
    const body = req.body as z.infer<typeof updateCustomerSchema>;
    const updated = await prisma.customer.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.companyName !== undefined ? { companyName: body.companyName || null } : {}),
        ...(body.email !== undefined ? { email: body.email || null } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.address !== undefined ? { address: body.address || null } : {}),
        ...(body.city !== undefined ? { city: body.city || null } : {}),
        ...(body.taxId !== undefined ? { taxId: body.taxId || null } : {}),
        ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });
    return sendSuccess(res, updated, { message: "Customer updated." });
  },
);

export default router;
