import { Router } from "express";
import { isCloudinaryConfigured } from "../config/cloudinary";
import { prisma } from "../config/db";
import { isSmtpConfigured } from "../config/env";
import { sendSuccess } from "../utils/apiResponse";
import authRoutes from "./auth.routes";
import customersRoutes from "./customers.routes";
import dashboardRoutes from "./dashboard.routes";
import eventsRoutes from "./events.routes";
import inventoryRoutes from "./inventory.routes";
import notificationsRoutes from "./notifications.routes";
import ordersRoutes from "./orders.routes";
import paymentsRoutes from "./payments.routes";
import usersRoutes from "./users.routes";
import workflowRoutes from "./workflow.routes";

const router = Router();

router.get("/health", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  return sendSuccess(res, {
    status: "ok",
    service: "Print Flow ERP API",
    database: "connected",
    storage: isCloudinaryConfigured() ? "cloudinary" : "local",
    smtpConfigured: isSmtpConfigured(),
    timestamp: new Date().toISOString(),
  });
});

router.use("/auth", authRoutes);
router.use("/users", usersRoutes);
router.use("/customers", customersRoutes);
router.use("/inventory", inventoryRoutes);
router.use("/orders", ordersRoutes);
router.use("/", workflowRoutes);
router.use("/payments", paymentsRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/notifications", notificationsRoutes);
router.use("/events", eventsRoutes);

export default router;
