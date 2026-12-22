import { Router } from "express";
import { prisma } from "../config/db";
import { eventHub, type RealtimeEvent } from "../services/events";
import { AppError } from "../utils/apiResponse";
import { verifyAccessToken } from "../utils/jwt";
import { isStaffRole } from "../utils/workflow";

const router = Router();

router.get("/", async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    const bearerToken = header?.startsWith("Bearer ") ? header.slice(7).trim() : null;
    const cookieToken = req.cookies?.accessToken as string | undefined;
    const queryToken = typeof req.query.token === "string" ? req.query.token.trim() : null;
    const token = bearerToken || cookieToken || queryToken;

    if (!token) {
      return next(new AppError(401, "Authentication required for event stream.", "UNAUTHORIZED"));
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      return next(new AppError(401, "Invalid or expired token.", "INVALID_TOKEN"));
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub, isActive: true },
      select: {
        id: true,
        role: true,
        customerProfile: { select: { id: true } },
      },
    });
    if (!user) {
      return next(new AppError(401, "User not found or inactive.", "UNAUTHORIZED"));
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const writeEvent = (eventName: string, data: unknown) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    writeEvent("connected", { userId: user.id, timestamp: new Date().toISOString() });

    const customerId = user.customerProfile?.id ?? null;
    const staff = isStaffRole(user.role);

    const listener = (evt: RealtimeEvent) => {
      if (evt.targetUserIds?.length && !evt.targetUserIds.includes(user.id)) {
        return;
      }
      if (!staff && evt.customerId !== customerId && !evt.targetUserIds?.includes(user.id)) {
        return;
      }
      writeEvent("update", evt);
    };

    eventHub.on("event", listener);

    const heartbeat = setInterval(() => {
      res.write(": heartbeat\n\n");
    }, 25000);

    req.on("close", () => {
      clearInterval(heartbeat);
      eventHub.off("event", listener);
    });
  } catch (error) {
    next(error);
  }
});

export default router;
