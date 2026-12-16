import express from "express";
import cors from "cors";
import compression from "compression";
import cookieParser from "cookie-parser";
import expressRateLimit from "express-rate-limit";
import dotenv from "dotenv";
import helm from "helmet";

import { dbConnection } from "./config/db";

dotenv.config({ path: [".env.local", ".env"] });

dbConnection
  .$connect()
  .then(() => {
    console.log("Database connected successfully.");
  })
  .catch((error: any) => {
    console.error("Database connection error:", error);
    process.exit(1);
  });

const app = express();
app.use(
  helm({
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
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);
app.use(compression());
app.use(cookieParser());
app.use(express.json());

const limiter = expressRateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
});
app.use(limiter);

app.get("/", (req, res) => {
  res.send("Hello, World!");
});

export default app;
