import app from "./app";
import { dbConnection } from "./config/db";
import { env } from "./config/env";
import { scanAndNotifyDelayedOrders } from "./services/notifications";

const port = env.PORT || 3000;

async function start() {
  await dbConnection.$connect();
  console.log("Database connected successfully.");

  const server = app.listen(port, () => {
    console.log(`Print Flow ERP server running on port ${port}`);
  });

  // Periodic delayed-order detection automation (every 30 minutes)
  const delayInterval = setInterval(() => {
    scanAndNotifyDelayedOrders().catch((err) => {
      console.error("[automation] delayed-order scan error:", err);
    });
  }, 30 * 60 * 1000);
  delayInterval.unref();

  const shutdown = async () => {
    clearInterval(delayInterval);
    server.close(async () => {
      await dbConnection.$disconnect();
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
