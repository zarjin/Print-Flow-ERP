import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import app from "../src/app";
import { prisma } from "../src/config/db";
import { WORKFLOW_STAGES } from "../src/utils/workflow";

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "PrintFlow@2026";
let server: http.Server;
let baseUrl = "";

const createdOrderIds: string[] = [];
const createdCustomerIds: string[] = [];
const createdInventoryIds: string[] = [];
const createdUserEmails: string[] = [];

async function api(
  path: string,
  options: RequestInit & { token?: string } = {},
) {
  const headers = new Headers(options.headers);
  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, body: json };
}

async function loginAs(email: string, password = DEMO_PASSWORD) {
  const res = await api("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data as {
    accessToken: string;
    refreshToken: string;
    user: { id: string; role: string; email: string; customerId: string | null };
  };
}

before(async () => {
  await prisma.$connect();
  server = app.listen(0);
  const addr = server.address();
  assert(addr && typeof addr === "object");
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  // Clean up test records created by this suite (never touch seeded demo records)
  if (createdOrderIds.length) {
    await prisma.notification.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await prisma.payment.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await prisma.inventoryMovement.deleteMany({ where: { orderId: { in: createdOrderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
  }
  if (createdInventoryIds.length) {
    await prisma.inventoryMovement.deleteMany({ where: { itemId: { in: createdInventoryIds } } });
    await prisma.inventoryItem.deleteMany({ where: { id: { in: createdInventoryIds } } });
  }
  if (createdCustomerIds.length) {
    await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
  }
  if (createdUserEmails.length) {
    const users = await prisma.user.findMany({
      where: { email: { in: createdUserEmails } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    if (userIds.length) {
      await prisma.customer.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  }
  server.close();
  await prisma.$disconnect();
});

describe("Print Flow ERP API Integration", () => {
  it("preserves legacy GET / and exposes /api/v1/health", async () => {
    const root = await api("/");
    assert.equal(root.status, 200);
    assert.equal(root.body, "Hello, World!");

    const health = await api("/api/v1/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.success, true);
    assert.equal(health.body.data.database, "connected");
  });

  it("handles registration, email verification, refresh rotation, and logout", async () => {
    const email = `verify-test-${Date.now()}@example.com`;
    createdUserEmails.push(email);

    const reg = await api("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Test Customer",
        email,
        password: "StrongPassword123!",
        phone: "+880 1700-000999",
      }),
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.success, true);
    const code = reg.body.data.devVerificationCode;
    assert.match(code, /^\d{6}$/);

    const badVerify = await api("/api/v1/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ email, code: "000000" === code ? "111111" : "000000" }),
    });
    assert.equal(badVerify.status, 400);

    const goodVerify = await api("/api/v1/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    });
    assert.equal(goodVerify.status, 200);
    assert.equal(goodVerify.body.data.verified, true);

    const meUnauth = await api("/api/v1/auth/me");
    assert.equal(meUnauth.status, 401);

    const meAuth = await api("/api/v1/auth/me", { token: reg.body.data.accessToken });
    assert.equal(meAuth.status, 200);
    assert.equal(meAuth.body.data.isEmailVerified, true);

    // Refresh token rotation invalidates previous refresh token
    const refreshed = await api("/api/v1/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken: reg.body.data.refreshToken }),
    });
    assert.equal(refreshed.status, 200);
    assert.ok(refreshed.body.data.accessToken);

    const replay = await api("/api/v1/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken: reg.body.data.refreshToken }),
    });
    assert.equal(replay.status, 401);

    const logout = await api("/api/v1/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refreshToken: refreshed.body.data.refreshToken }),
    });
    assert.equal(logout.status, 200);
  });

  it("enforces all 11 workflow stages, invalid transitions, RBAC, rework, inventory automation, comments, attachments, and payments", async () => {
    const admin = await loginAs("admin@printflow.erp");
    const designer = await loginAs("designer@printflow.erp");
    const sales = await loginAs("sales@printflow.erp");
    const printer = await loginAs("printer@printflow.erp");
    const qc = await loginAs("qc@printflow.erp");
    const dispatch = await loginAs("dispatch@printflow.erp");
    const customer = await loginAs("client@apexretail.example");

    // Create test customer
    const custRes = await api("/api/v1/customers", {
      method: "POST",
      token: sales.accessToken,
      body: JSON.stringify({
        name: "Integration Print Co",
        companyName: "IPC Ltd",
        phone: "+880 1711-998877",
      }),
    });
    assert.equal(custRes.status, 201);
    const custId = custRes.body.data.id as string;
    createdCustomerIds.push(custId);

    // Customer role cannot create orders
    const forbiddenOrder = await api("/api/v1/orders", {
      method: "POST",
      token: customer.accessToken,
      body: JSON.stringify({ customerId: custId, title: "Should Fail" }),
    });
    assert.equal(forbiddenOrder.status, 403);

    // Create inventory item (stock 100, reorder 85 => consuming 20 triggers low-stock!)
    const invRes = await api("/api/v1/inventory", {
      method: "POST",
      token: admin.accessToken,
      body: JSON.stringify({
        sku: `TEST-INV-${Date.now()}`,
        name: "Integration Test Cardstock",
        category: "PAPER",
        unit: "sheets",
        quantityOnHand: 100,
        reorderLevel: 85,
        unitCost: 0.5,
      }),
    });
    assert.equal(invRes.status, 201);
    const invId = invRes.body.data.id as string;
    createdInventoryIds.push(invId);

    // Create printing order linked to inventory
    const orderRes = await api("/api/v1/orders", {
      method: "POST",
      token: sales.accessToken,
      body: JSON.stringify({
        customerId: custId,
        title: "End-to-End Integration Brochures",
        printType: "OFFSET",
        quantity: 200,
        priority: "HIGH",
        dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        items: [
          {
            inventoryItemId: invId,
            name: "Tri-fold Brochure Print",
            quantity: 200,
            unitPrice: 2.5,
            materialQty: 20,
          },
        ],
      }),
    });
    assert.equal(orderRes.status, 201);
    const orderId = orderRes.body.data.id as string;
    const trackingId = orderRes.body.data.trackingId as string;
    createdOrderIds.push(orderId);

    assert.match(trackingId, /^PFE-\d{4}-\d{5}$/);
    assert.equal(orderRes.body.data.stages.length, 11);
    assert.equal(orderRes.body.data.currentStage, "ORDER_CREATED");
    assert.equal(orderRes.body.data.progressPercent, 0);
    assert.equal(orderRes.body.data.totalAmount, 500);

    // Customer cannot access another customer's order
    const otherCustRead = await api(`/api/v1/orders/${orderId}`, { token: customer.accessToken });
    assert.equal(otherCustRead.status, 403);

    // Invalid jump ahead blocked
    const skipAttempt = await api(`/api/v1/orders/${orderId}/stages/PRINTING`, {
      method: "PATCH",
      token: admin.accessToken,
      body: JSON.stringify({ status: "IN_PROGRESS" }),
    });
    assert.equal(skipAttempt.status, 409);
    assert.equal(skipAttempt.body.code, "INVALID_TRANSITION");

    // Blocking without reason rejected
    const blockNoReason = await api(`/api/v1/orders/${orderId}/stages/ORDER_CREATED`, {
      method: "PATCH",
      token: sales.accessToken,
      body: JSON.stringify({ status: "BLOCKED" }),
    });
    assert.equal(blockNoReason.status, 400);

    // Stage 1 -> 2 (Sales completes ORDER_CREATED)
    const s1 = await api(`/api/v1/orders/${orderId}/stages/ORDER_CREATED`, {
      method: "PATCH",
      token: sales.accessToken,
      body: JSON.stringify({ status: "COMPLETED", note: "Specs verified" }),
    });
    assert.equal(s1.status, 200);
    assert.equal(s1.body.data.currentStage, "DESIGN_REVIEW");

    // Unauthorized role blocked (Printer cannot update DESIGN_REVIEW)
    const badRole = await api(`/api/v1/orders/${orderId}/stages/DESIGN_REVIEW`, {
      method: "PATCH",
      token: printer.accessToken,
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    assert.equal(badRole.status, 403);

    // Stage 2 -> 3 (Designer completes DESIGN_REVIEW -> DESIGN_APPROVAL awaits approval)
    const s2 = await api(`/api/v1/orders/${orderId}/stages/DESIGN_REVIEW`, {
      method: "PATCH",
      token: designer.accessToken,
      body: JSON.stringify({ status: "COMPLETED", note: "Bleed checked" }),
    });
    assert.equal(s2.status, 200);
    assert.equal(s2.body.data.currentStage, "DESIGN_APPROVAL");
    assert.equal(s2.body.data.currentStageStatus, "AWAITING_APPROVAL");

    // Designer CANNOT self-approve DESIGN_APPROVAL
    const selfApprove = await api(`/api/v1/orders/${orderId}/stages/DESIGN_APPROVAL`, {
      method: "PATCH",
      token: designer.accessToken,
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    assert.equal(selfApprove.status, 403);

    // Rework without reason rejected
    const reworkNoReason = await api(`/api/v1/orders/${orderId}/stages/DESIGN_REVIEW`, {
      method: "PATCH",
      token: sales.accessToken,
      body: JSON.stringify({ status: "IN_PROGRESS" }),
    });
    assert.equal(reworkNoReason.status, 400);
    assert.equal(reworkNoReason.body.code, "REWORK_REASON_REQUIRED");

    // Valid rework back to DESIGN_REVIEW with reason
    const reworkOk = await api(`/api/v1/orders/${orderId}/stages/DESIGN_REVIEW`, {
      method: "PATCH",
      token: sales.accessToken,
      body: JSON.stringify({ status: "IN_PROGRESS", note: "Adjust logo margin" }),
    });
    assert.equal(reworkOk.status, 200);
    assert.equal(reworkOk.body.data.currentStage, "DESIGN_REVIEW");

    // Re-complete DESIGN_REVIEW -> DESIGN_APPROVAL -> PRE_PRESS -> PRINTING_QUEUE -> PRINTING
    assert.equal(
      (await api(`/api/v1/orders/${orderId}/stages/DESIGN_REVIEW`, {
        method: "PATCH",
        token: designer.accessToken,
        body: JSON.stringify({ status: "COMPLETED" }),
      })).status,
      200,
    );
    assert.equal(
      (await api(`/api/v1/orders/${orderId}/stages/DESIGN_APPROVAL`, {
        method: "PATCH",
        token: admin.accessToken,
        body: JSON.stringify({ status: "COMPLETED", note: "Approved by client" }),
      })).status,
      200,
    );
    assert.equal(
      (await api(`/api/v1/orders/${orderId}/stages/PRE_PRESS`, {
        method: "PATCH",
        token: designer.accessToken,
        body: JSON.stringify({ status: "COMPLETED" }),
      })).status,
      200,
    );
    const enterPrinting = await api(`/api/v1/orders/${orderId}/stages/PRINTING_QUEUE`, {
      method: "PATCH",
      token: printer.accessToken,
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    assert.equal(enterPrinting.status, 200);
    assert.equal(enterPrinting.body.data.currentStage, "PRINTING");
    assert.equal(enterPrinting.body.data.inventoryConsumed, true);

    // Verify auto-consumed inventory (100 - 20 = 80)
    const invAfter = await prisma.inventoryItem.findUniqueOrThrow({ where: { id: invId } });
    assert.equal(Number(invAfter.quantityOnHand), 80);

    // Advance to QUALITY_CONTROL then test rework back to PRINTING (verify NO double deduction!)
    assert.equal(
      (await api(`/api/v1/orders/${orderId}/stages/PRINTING`, {
        method: "PATCH",
        token: printer.accessToken,
        body: JSON.stringify({ status: "COMPLETED" }),
      })).status,
      200,
    );
    assert.equal(
      (await api(`/api/v1/orders/${orderId}/stages/FINISHING`, {
        method: "PATCH",
        token: admin.accessToken,
        body: JSON.stringify({ status: "COMPLETED" }),
      })).status,
      200,
    );
    const qcRework = await api(`/api/v1/orders/${orderId}/stages/PRINTING`, {
      method: "PATCH",
      token: qc.accessToken,
      body: JSON.stringify({ status: "IN_PROGRESS", note: "Color banding on sheet 12" }),
    });
    assert.equal(qcRework.status, 200);
    assert.equal(qcRework.body.data.currentStage, "PRINTING");

    const invAfterRework = await prisma.inventoryItem.findUniqueOrThrow({ where: { id: invId } });
    assert.equal(Number(invAfterRework.quantityOnHand), 80);

    // Finish remaining stages through DELIVERED
    for (const [st, tok] of [
      ["PRINTING", printer.accessToken],
      ["FINISHING", admin.accessToken],
      ["QUALITY_CONTROL", qc.accessToken],
      ["PACKAGING", dispatch.accessToken],
      ["READY_FOR_DELIVERY", dispatch.accessToken],
      ["DELIVERED", dispatch.accessToken],
    ] as const) {
      const stepRes = await api(`/api/v1/orders/${orderId}/stages/${st}`, {
        method: "PATCH",
        token: tok,
        body: JSON.stringify({ status: "COMPLETED" }),
      });
      assert.equal(stepRes.status, 200, `Failed completing ${st}: ${JSON.stringify(stepRes.body)}`);
    }

    const finalOrder = await api(`/api/v1/orders/${orderId}`, { token: admin.accessToken });
    assert.equal(finalOrder.body.data.status, "COMPLETED");
    assert.equal(finalOrder.body.data.progressPercent, 100);
    assert.ok(finalOrder.body.data.deliveredAt);

    // Further mutation after DELIVERED is rejected
    const afterDelivered = await api(`/api/v1/orders/${orderId}/stages/DELIVERED`, {
      method: "PATCH",
      token: admin.accessToken,
      body: JSON.stringify({ status: "IN_PROGRESS" }),
    });
    assert.equal(afterDelivered.status, 409);

    // Comments
    const commentRes = await api(`/api/v1/orders/${orderId}/comments`, {
      method: "POST",
      token: admin.accessToken,
      body: JSON.stringify({ body: "Internal wrap-up note", isInternal: true }),
    });
    assert.equal(commentRes.status, 201);

    // File upload + download + delete (local storage fallback)
    const form = new FormData();
    form.append("category", "QC_REPORT");
    form.append("file", new Blob(["QC Report OK\n"], { type: "text/plain" }), "qc-report.txt");
    const uploadRes = await api(`/api/v1/orders/${orderId}/attachments`, {
      method: "POST",
      token: qc.accessToken,
      body: form,
    });
    assert.equal(uploadRes.status, 201);
    const attachmentId = uploadRes.body.data.id as string;

    const dlRes = await fetch(`${baseUrl}/api/v1/orders/${orderId}/attachments/${attachmentId}/download`, {
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    assert.equal(dlRes.status, 200);
    assert.equal(await dlRes.text(), "QC Report OK\n");

    // Unsupported file type rejected
    const badForm = new FormData();
    badForm.append("file", new Blob(["bad"], { type: "application/x-msdownload" }), "malware.exe");
    const badUpload = await api(`/api/v1/orders/${orderId}/attachments`, {
      method: "POST",
      token: admin.accessToken,
      body: badForm,
    });
    assert.equal(badUpload.status, 400);

    const delRes = await api(`/api/v1/orders/${orderId}/attachments/${attachmentId}`, {
      method: "DELETE",
      token: admin.accessToken,
    });
    assert.equal(delRes.status, 200);

    // Payments: partial -> paid -> refund
    const pay1 = await api("/api/v1/payments", {
      method: "POST",
      token: sales.accessToken,
      body: JSON.stringify({ orderId, amount: 200, method: "BANK_TRANSFER", reference: "TXN-1" }),
    });
    assert.equal(pay1.status, 201);
    assert.equal(pay1.body.data.orderPayment.paymentStatus, "PARTIAL");

    const pay2 = await api("/api/v1/payments", {
      method: "POST",
      token: sales.accessToken,
      body: JSON.stringify({ orderId, amount: 300, method: "CASH", reference: "TXN-2" }),
    });
    assert.equal(pay2.status, 201);
    assert.equal(pay2.body.data.orderPayment.paymentStatus, "PAID");

    const refund = await api(`/api/v1/payments/${pay2.body.data.payment.id}/status`, {
      method: "PATCH",
      token: admin.accessToken,
      body: JSON.stringify({ status: "REFUNDED", note: "Overpayment adjustment" }),
    });
    assert.equal(refund.status, 200);
    assert.equal(refund.body.data.orderPayment.paymentStatus, "PARTIAL");

    // Public tracking lookup by unique tracking ID
    const track = await api(`/api/v1/orders/track/${trackingId}`);
    assert.equal(track.status, 200);
    assert.equal(track.body.data.progressPercent, 100);
    assert.equal(track.body.data.stages.length, WORKFLOW_STAGES.length);

    // Dashboard analytics
    const dash = await api("/api/v1/dashboard", { token: admin.accessToken });
    assert.equal(dash.status, 200);
    const { kpis, performance, stageBreakdown } = dash.body.data;
    assert.equal(typeof kpis.totalPrintingOrders, "number");
    assert.equal(typeof kpis.pendingOrders, "number");
    assert.equal(typeof kpis.inProductionOrders, "number");
    assert.equal(typeof kpis.completedOrders, "number");
    assert.equal(typeof kpis.delayedOrders, "number");
    assert.equal(typeof kpis.awaitingApproval, "number");
    assert.equal(stageBreakdown.length, 11);
    assert.equal(performance.dailyThroughput.length, 14);
    assert.equal(performance.stageTurnaround.length, 11);
  });
});
