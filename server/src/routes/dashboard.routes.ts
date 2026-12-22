import { Router } from "express";
import { prisma } from "../config/db";
import { requireAuth } from "../middleware/auth";
import { serializeOrderSummary } from "../services/workflow.service";
import { sendSuccess } from "../utils/apiResponse";
import { roundMoney, toNumber } from "../utils/decimal";
import {
  IN_PRODUCTION_STAGES,
  PENDING_STAGES,
  STAGE_LABELS,
  STAGE_SHORT_LABELS,
  WORKFLOW_STAGES,
  isOrderDelayed,
} from "../utils/workflow";

const router = Router();

router.get("/", requireAuth, async (req, res) => {
  const isCustomer = req.user!.role === "CUSTOMER";
  const baseWhere: any = { isArchived: false };
  if (isCustomer) {
    baseWhere.customerId = req.user!.customerId ?? "__none__";
  }

  const now = new Date();
  const fourteenDaysAgo = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
  fourteenDaysAgo.setUTCHours(0, 0, 0, 0);

  const [orders, stages, inventoryItems, recentPayments] = await Promise.all([
    prisma.order.findMany({
      where: baseWhere,
      include: {
        customer: { select: { id: true, code: true, name: true, companyName: true } },
        assignedTo: { select: { id: true, name: true, role: true } },
        stages: { select: { stage: true, status: true, startedAt: true, completedAt: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.orderStage.findMany({
      where: {
        order: baseWhere,
        startedAt: { not: null },
        completedAt: { not: null },
      },
      select: { stage: true, startedAt: true, completedAt: true },
    }),
    isCustomer
      ? Promise.resolve([])
      : prisma.inventoryItem.findMany({
          where: { isActive: true },
          select: {
            id: true,
            sku: true,
            name: true,
            unit: true,
            category: true,
            quantityOnHand: true,
            reorderLevel: true,
          },
        }),
    prisma.payment.aggregate({
      where: {
        status: "COMPLETED",
        ...(isCustomer ? { customerId: req.user!.customerId ?? "__none__" } : {}),
      },
      _sum: { amount: true },
    }),
  ]);

  const activeNonCancelled = orders.filter((o) => o.status !== "CANCELLED");

  const totalPrintingOrders = activeNonCancelled.length;
  const pendingOrders = activeNonCancelled.filter(
    (o) =>
      o.status !== "COMPLETED" &&
      PENDING_STAGES.includes(o.currentStage),
  ).length;
  const inProductionOrders = activeNonCancelled.filter(
    (o) =>
      o.status !== "COMPLETED" &&
      IN_PRODUCTION_STAGES.includes(o.currentStage),
  ).length;
  const completedOrders = activeNonCancelled.filter(
    (o) => o.status === "COMPLETED" || o.currentStage === "DELIVERED",
  ).length;
  const delayedOrdersList = activeNonCancelled.filter((o) => isOrderDelayed(o));
  const awaitingApprovalList = activeNonCancelled.filter(
    (o) =>
      o.status !== "COMPLETED" &&
      (o.currentStage === "DESIGN_APPROVAL" ||
        o.stages.some((s) => s.stage === o.currentStage && s.status === "AWAITING_APPROVAL")),
  );
  const readyForDelivery = activeNonCancelled.filter(
    (o) => o.status !== "COMPLETED" && o.currentStage === "READY_FOR_DELIVERY",
  ).length;

  // Stage-by-stage distribution (active orders across all 11 stages)
  const stageBreakdown = WORKFLOW_STAGES.map((stage) => ({
    stage,
    label: STAGE_LABELS[stage],
    shortLabel: STAGE_SHORT_LABELS[stage],
    count: activeNonCancelled.filter((o) => o.currentStage === stage).length,
  }));

  // Production performance: average turnaround hours per stage from real timestamps
  const stageTurnaround = WORKFLOW_STAGES.map((stage) => {
    const samples = stages
      .filter((s) => s.stage === stage && s.startedAt && s.completedAt)
      .map((s) => (s.completedAt!.getTime() - s.startedAt!.getTime()) / (1000 * 60 * 60))
      .filter((hours) => hours >= 0 && hours < 2000);
    const avgHours = samples.length
      ? roundMoney(samples.reduce((a, b) => a + b, 0) / samples.length)
      : 0;
    return {
      stage,
      label: STAGE_LABELS[stage],
      shortLabel: STAGE_SHORT_LABELS[stage],
      avgHours,
      completedCount: samples.length,
    };
  });

  // On-time delivery rate
  const deliveredWithDue = activeNonCancelled.filter((o) => o.deliveredAt && o.dueDate);
  const deliveredOnTime = deliveredWithDue.filter(
    (o) => o.deliveredAt!.getTime() <= o.dueDate!.getTime(),
  );
  const onTimeRate = deliveredWithDue.length
    ? Math.round((deliveredOnTime.length / deliveredWithDue.length) * 100)
    : totalPrintingOrders > 0
      ? Math.round(
          ((totalPrintingOrders - delayedOrdersList.length) / totalPrintingOrders) * 100,
        )
      : 100;

  // Average progress across open orders
  const openOrders = activeNonCancelled.filter((o) => o.status !== "COMPLETED");
  const avgProgressPercent = openOrders.length
    ? Math.round(openOrders.reduce((s, o) => s + o.progressPercent, 0) / openOrders.length)
    : totalPrintingOrders > 0
      ? 100
      : 0;

  // 14-day daily created vs completed throughput
  const dailyThroughput: Array<{ date: string; label: string; created: number; completed: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const day = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const iso = day.toISOString().slice(0, 10);
    const label = day.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    dailyThroughput.push({
      date: iso,
      label,
      created: activeNonCancelled.filter((o) => o.createdAt.toISOString().slice(0, 10) === iso)
        .length,
      completed: activeNonCancelled.filter(
        (o) => o.deliveredAt && o.deliveredAt.toISOString().slice(0, 10) === iso,
      ).length,
    });
  }

  // Revenue summary
  const totalRevenueBilled = roundMoney(
    activeNonCancelled.reduce((sum, o) => sum + toNumber(o.totalAmount), 0),
  );
  const totalCollected = roundMoney(toNumber(recentPayments._sum.amount));
  const outstandingBalance = roundMoney(Math.max(0, totalRevenueBilled - totalCollected));

  // Low stock items
  const lowStockAlerts = inventoryItems
    .map((i) => ({
      id: i.id,
      sku: i.sku,
      name: i.name,
      category: i.category,
      unit: i.unit,
      quantityOnHand: toNumber(i.quantityOnHand),
      reorderLevel: toNumber(i.reorderLevel),
    }))
    .filter((i) => i.quantityOnHand <= i.reorderLevel)
    .slice(0, 8);

  // Employee workload (staff view only)
  let workload: Array<{ id: string; name: string; role: string; activeStages: number; completedStages: number }> = [];
  if (!isCustomer) {
    const staff = await prisma.user.findMany({
      where: { isActive: true, role: { not: "CUSTOMER" } },
      select: {
        id: true,
        name: true,
        role: true,
        _count: {
          select: {
            assignedStages: {
              where: { status: { in: ["IN_PROGRESS", "AWAITING_APPROVAL", "BLOCKED"] } },
            },
            completedStages: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });
    workload = staff
      .map((s) => ({
        id: s.id,
        name: s.name,
        role: s.role,
        activeStages: s._count.assignedStages,
        completedStages: s._count.completedStages,
      }))
      .sort((a, b) => b.activeStages - a.activeStages || b.completedStages - a.completedStages)
      .slice(0, 8);
  }

  return sendSuccess(res, {
    kpis: {
      totalPrintingOrders,
      pendingOrders,
      inProductionOrders,
      completedOrders,
      delayedOrders: delayedOrdersList.length,
      awaitingApproval: awaitingApprovalList.length,
      readyForDelivery,
    },
    performance: {
      onTimeRate,
      avgProgressPercent,
      totalRevenueBilled,
      totalCollected,
      outstandingBalance,
      stageTurnaround,
      dailyThroughput,
    },
    stageBreakdown,
    delayedOrders: delayedOrdersList.slice(0, 6).map(serializeOrderSummary),
    awaitingApprovalOrders: awaitingApprovalList.slice(0, 6).map(serializeOrderSummary),
    lowStockAlerts,
    workload,
    recentOrders: activeNonCancelled.slice(0, 8).map(serializeOrderSummary),
  });
});

export default router;
