import type { Prisma } from "../generated/prisma/client";

export async function generateTrackingId(
  tx: Prisma.TransactionClient,
  date = new Date(),
): Promise<string> {
  const year = date.getUTCFullYear();
  const rows = await tx.$queryRaw<Array<{ lastNumber: number }>>`
    INSERT INTO "TrackingCounter" ("year", "lastNumber")
    VALUES (${year}, 1)
    ON CONFLICT ("year")
    DO UPDATE SET "lastNumber" = "TrackingCounter"."lastNumber" + 1
    RETURNING "lastNumber"
  `;
  const seq = rows[0]?.lastNumber ?? 1;
  return `PFE-${year}-${String(seq).padStart(5, "0")}`;
}

export async function generateCustomerCode(
  tx: Prisma.TransactionClient,
): Promise<string> {
  const count = await tx.customer.count();
  const next = count + 1;
  const candidate = `CUST-${String(next).padStart(4, "0")}`;
  const existing = await tx.customer.findUnique({ where: { code: candidate } });
  if (!existing) return candidate;
  const randomSuffix = Math.floor(100 + Math.random() * 900);
  return `CUST-${String(next).padStart(4, "0")}-${randomSuffix}`;
}
