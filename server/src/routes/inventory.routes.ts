import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { requireAuth, requireRoles } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { eventHub } from "../services/events";
import { createNotifications, getUserIdsByRoles } from "../services/notifications";
import { AppError, buildPaginationMeta, parsePagination, sendSuccess } from "../utils/apiResponse";
import { roundMoney, toNumber } from "../utils/decimal";
import { STAFF_ROLES } from "../utils/workflow";

const router = Router();

const categoryEnum = z.enum([
  "PAPER",
  "INK",
  "VINYL",
  "BANNER",
  "FINISHING_SUPPLY",
  "PACKAGING",
  "OTHER",
]);

const createItemSchema = z.object({
  sku: z.string().trim().min(2).max(50),
  name: z.string().trim().min(2).max(120),
  category: categoryEnum.default("PAPER"),
  unit: z.string().trim().min(1).max(30),
  quantityOnHand: z.number().min(0).default(0),
  reorderLevel: z.number().min(0).default(10),
  unitCost: z.number().min(0).default(0),
  supplier: z.string().trim().max(120).optional().nullable(),
  location: z.string().trim().max(80).optional().nullable(),
});

const updateItemSchema = createItemSchema.omit({ quantityOnHand: true }).partial().extend({
  isActive: z.boolean().optional(),
});

const movementSchema = z.object({
  type: z.enum(["PURCHASE", "RESERVE", "CONSUME", "ADJUSTMENT", "RETURN"]),
  quantity: z.number().refine((v) => v !== 0, "Quantity cannot be zero."),
  note: z.string().trim().max(300).optional(),
  orderId: z.string().trim().optional().nullable(),
});

function serializeItem(item: any) {
  const qty = toNumber(item.quantityOnHand);
  const reorder = toNumber(item.reorderLevel);
  const cost = toNumber(item.unitCost);
  return {
    ...item,
    quantityOnHand: qty,
    reorderLevel: reorder,
    unitCost: cost,
    stockValue: roundMoney(qty * cost),
    isLowStock: qty <= reorder,
  };
}

router.get("/", requireAuth, requireRoles(...STAFF_ROLES), async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
  const search = String(req.query.search ?? "").trim();
  const category = String(req.query.category ?? "").trim();
  const lowStockOnly = req.query.lowStock === "true";

  const where: any = {};
  if (search) {
    where.OR = [
      { sku: { contains: search, mode: "insensitive" } },
      { name: { contains: search, mode: "insensitive" } },
      { supplier: { contains: search, mode: "insensitive" } },
    ];
  }
  if (category && categoryEnum.safeParse(category).success) {
    where.category = category;
  }

  let items = await prisma.inventoryItem.findMany({
    where,
    orderBy: [{ name: "asc" }],
    include: {
      movements: {
        take: 5,
        orderBy: { createdAt: "desc" },
        include: { performedBy: { select: { name: true } } },
      },
    },
  });

  if (lowStockOnly) {
    items = items.filter((item) => toNumber(item.quantityOnHand) <= toNumber(item.reorderLevel));
  }

  const total = items.length;
  const paged = items.slice(skip, skip + limit).map((item) => ({
    ...serializeItem(item),
    movements: item.movements.map((m) => ({ ...m, quantity: toNumber(m.quantity) })),
  }));

  return sendSuccess(res, paged, { meta: buildPaginationMeta(page, limit, total) });
});

router.post(
  "/",
  requireAuth,
  requireRoles("ADMIN", "MANAGER", "PREPRESS", "PRINTER"),
  validateBody(createItemSchema),
  async (req, res) => {
    const body = req.body as z.infer<typeof createItemSchema>;
    const created = await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.create({
        data: {
          sku: body.sku.toUpperCase(),
          name: body.name,
          category: body.category,
          unit: body.unit,
          quantityOnHand: body.quantityOnHand,
          reorderLevel: body.reorderLevel,
          unitCost: body.unitCost,
          supplier: body.supplier || null,
          location: body.location || null,
        },
      });
      if (body.quantityOnHand > 0) {
        await tx.inventoryMovement.create({
          data: {
            itemId: item.id,
            type: "PURCHASE",
            quantity: body.quantityOnHand,
            note: "Initial stock balance",
            performedById: req.user!.id,
          },
        });
      }
      return item;
    });

    eventHub.broadcast({
      type: "inventory.updated",
      payload: { itemId: created.id, sku: created.sku },
    });

    return sendSuccess(res, serializeItem(created), {
      status: 201,
      message: "Inventory item created.",
    });
  },
);

router.patch(
  "/:id",
  requireAuth,
  requireRoles("ADMIN", "MANAGER", "PREPRESS", "PRINTER"),
  validateBody(updateItemSchema),
  async (req, res) => {
    const id = String(req.params.id);
    const body = req.body as z.infer<typeof updateItemSchema>;
    const updated = await prisma.inventoryItem.update({
      where: { id },
      data: {
        ...(body.sku !== undefined ? { sku: body.sku.toUpperCase() } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.unit !== undefined ? { unit: body.unit } : {}),
        ...(body.reorderLevel !== undefined ? { reorderLevel: body.reorderLevel } : {}),
        ...(body.unitCost !== undefined ? { unitCost: body.unitCost } : {}),
        ...(body.supplier !== undefined ? { supplier: body.supplier || null } : {}),
        ...(body.location !== undefined ? { location: body.location || null } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });
    return sendSuccess(res, serializeItem(updated), { message: "Inventory item updated." });
  },
);

router.post(
  "/:id/movements",
  requireAuth,
  requireRoles("ADMIN", "MANAGER", "PREPRESS", "PRINTER", "FINISHER"),
  validateBody(movementSchema),
  async (req, res) => {
    const id = String(req.params.id);
    const body = req.body as z.infer<typeof movementSchema>;

    const result = await prisma.$transaction(async (tx) => {
      const item = await tx.inventoryItem.findUnique({ where: { id } });
      if (!item) {
        throw new AppError(404, "Inventory item not found.", "NOT_FOUND");
      }

      const currentQty = toNumber(item.quantityOnHand);
      let delta = body.quantity;
      if (["CONSUME", "RESERVE"].includes(body.type)) {
        delta = -Math.abs(body.quantity);
      } else if (["PURCHASE", "RETURN"].includes(body.type)) {
        delta = Math.abs(body.quantity);
      }

      const nextQty = roundMoney(currentQty + delta);
      if (nextQty < 0) {
        throw new AppError(
          409,
          `Insufficient stock for ${item.name}. Available: ${currentQty} ${item.unit}.`,
          "INSUFFICIENT_INVENTORY",
        );
      }

      const updatedItem = await tx.inventoryItem.update({
        where: { id },
        data: { quantityOnHand: nextQty },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          itemId: id,
          orderId: body.orderId || null,
          type: body.type,
          quantity: Math.abs(body.quantity),
          note: body.note || null,
          performedById: req.user!.id,
        },
        include: { performedBy: { select: { name: true, role: true } } },
      });

      return { updatedItem, movement };
    });

    const serialized = serializeItem(result.updatedItem);
    if (serialized.isLowStock) {
      const managers = await getUserIdsByRoles(["ADMIN", "MANAGER"]);
      await createNotifications({
        userIds: managers,
        orderId: body.orderId || null,
        type: "LOW_STOCK",
        title: `Low stock alert: ${serialized.name}`,
        message: `${serialized.sku} is at ${serialized.quantityOnHand} ${serialized.unit} (reorder level: ${serialized.reorderLevel}).`,
      });
    }

    eventHub.broadcast({
      type: "inventory.updated",
      payload: {
        itemId: serialized.id,
        sku: serialized.sku,
        quantityOnHand: serialized.quantityOnHand,
      },
    });

    return sendSuccess(
      res,
      {
        item: serialized,
        movement: { ...result.movement, quantity: toNumber(result.movement.quantity) },
      },
      { status: 201, message: "Stock movement recorded." },
    );
  },
);

export default router;
