import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { env } from "./env";

function isNeonConnectionString(url: string): boolean {
  return /neon\.tech|neon\.build/i.test(url);
}

function createAdapter(connectionString: string) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }
  if (isNeonConnectionString(connectionString)) {
    return new PrismaNeon({ connectionString });
  }
  return new PrismaPg({ connectionString });
}

const adapter = createAdapter(env.DATABASE_URL);

export const prisma = new PrismaClient({
  adapter,
});

// Preserved export name for backward compatibility with existing imports.
export const dbConnection = prisma;
