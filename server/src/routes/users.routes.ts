import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { requireAuth, requireRoles } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { AppError, buildPaginationMeta, parsePagination, sendSuccess } from "../utils/apiResponse";
import { hashingPassword } from "../utils/argon";
import { STAFF_ROLES } from "../utils/workflow";

const router = Router();

const userRoleEnum = z.enum([
  "ADMIN",
  "MANAGER",
  "SALES",
  "DESIGNER",
  "PREPRESS",
  "PRINTER",
  "FINISHER",
  "QC",
  "DISPATCH",
  "CUSTOMER",
]);

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
  role: userRoleEnum,
  phone: z.string().trim().max(30).optional().nullable(),
  department: z.string().trim().max(80).optional().nullable(),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: userRoleEnum.optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  department: z.string().trim().max(80).optional().nullable(),
  isActive: z.boolean().optional(),
  password: z.string().min(8).max(128).optional(),
});

// Staff directory for stage assignment dropdowns
router.get("/staff", requireAuth, requireRoles(...STAFF_ROLES), async (_req, res) => {
  const staff = await prisma.user.findMany({
    where: {
      isActive: true,
      role: { in: [...STAFF_ROLES] },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      department: true,
      phone: true,
    },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });

  return sendSuccess(res, staff);
});

router.get("/", requireAuth, requireRoles("ADMIN", "MANAGER"), async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
  const search = String(req.query.search ?? "").trim();
  const role = String(req.query.role ?? "").trim();

  const where: any = {};
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { department: { contains: search, mode: "insensitive" } },
    ];
  }
  if (role && userRoleEnum.safeParse(role).success) {
    where.role = role;
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        department: true,
        isActive: true,
        isEmailVerified: true,
        createdAt: true,
        _count: {
          select: {
            assignedOrders: true,
            assignedStages: { where: { status: { in: ["IN_PROGRESS", "AWAITING_APPROVAL"] } } },
          },
        },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return sendSuccess(res, users, { meta: buildPaginationMeta(page, limit, total) });
});

router.post("/", requireAuth, requireRoles("ADMIN"), validateBody(createUserSchema), async (req, res) => {
  const data = req.body as z.infer<typeof createUserSchema>;
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) {
    throw new AppError(409, "A user with that email already exists.", "EMAIL_EXISTS");
  }

  const passwordHash = await hashingPassword(data.password);
  const created = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      password: passwordHash,
      role: data.role,
      phone: data.phone ?? null,
      department: data.department ?? null,
      isEmailVerified: true,
      emailVerifiedAt: new Date(),
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      phone: true,
      department: true,
      isActive: true,
      isEmailVerified: true,
      createdAt: true,
    },
  });

  return sendSuccess(res, created, { status: 201, message: "Team member created." });
});

router.patch("/:id", requireAuth, requireRoles("ADMIN"), validateBody(updateUserSchema), async (req, res) => {
  const id = String(req.params.id);
  const data = req.body as z.infer<typeof updateUserSchema>;
  const updateData: Record<string, unknown> = {
    ...(data.name !== undefined ? { name: data.name } : {}),
    ...(data.role !== undefined ? { role: data.role } : {}),
    ...(data.phone !== undefined ? { phone: data.phone } : {}),
    ...(data.department !== undefined ? { department: data.department } : {}),
    ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
  };
  if (data.password) {
    updateData.password = await hashingPassword(data.password);
  }

  const updated = await prisma.user.update({
    where: { id },
    data: updateData,
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      phone: true,
      department: true,
      isActive: true,
      isEmailVerified: true,
      updatedAt: true,
    },
  });

  return sendSuccess(res, updated, { message: "User updated." });
});

export default router;
