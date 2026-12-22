import express from "express";
import cors from "cors";
import compression from "compression";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import helm from "helmet";

import { env, getAllowedOrigins } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import apiRouter from "./routes/index";

const app = express();
const allowedOrigins = getAllowedOrigins();

app.use(
  helm({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: {
      directives: {
        "default-src": ["'self'"],
        "img-src": ["'self'", "data:", "https:"],
        "script-src": ["'self'"],
        "style-src": ["'self'", "https:"],
      },
    },
  }),
);

app.use(
  cors({
    origin(origin, callback) {
      // Allow same-origin / server-to-server / curl requests without Origin header
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin) || (env.NODE_ENV !== "production" && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);

app.use(
  compression({
    filter: (req, res) => {
      if (req.headers.accept?.includes("text/event-stream") || req.path === "/api/v1/events") {
        return false;
      }
      return compression.filter(req, res);
    },
  }),
);
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === "production" ? 300 : 2000,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Preserved root route for backward compatibility
app.get("/", (_req, res) => {
  res.send("Hello, World!");
});

app.use("/api/v1", apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
