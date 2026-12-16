import { config } from "dotenv";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../generated/prisma/client";

config({ path: [".env.local", ".env"] });

const adapter = new PrismaNeon({
  connectionString: process.env.DATABASE_URL!,
});

export const prisma = new PrismaClient({
  adapter,
});

export const dbConnection = prisma;

export async function main() {
  const user = await prisma.user.create({
    data: { email: `ada-${Date.now()}@example.com`, name: "Ada" },
  });
  const found = await prisma.user.findUnique({ where: { id: user.id } });
  console.log("User:", found);

  const [row] = await prisma.$queryRaw<{ version: string }[]>`SELECT version()`;
  console.log("Postgres version:", row.version);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
