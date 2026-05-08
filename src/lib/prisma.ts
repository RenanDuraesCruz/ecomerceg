import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";

declare global {
  var __prisma: PrismaClient | undefined;
}

function createPrisma() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set.");
  }
  // Strip the "file:" prefix so better-sqlite3 gets a real filesystem path.
  const filename = url.startsWith("file:") ? url.slice("file:".length) : url;
  const adapter = new PrismaBetterSqlite3({ url: `file:${filename}` });
  return new PrismaClient({ adapter, log: ["warn", "error"] });
}

export const prisma = global.__prisma ?? createPrisma();

if (process.env.NODE_ENV !== "production") {
  global.__prisma = prisma;
}
