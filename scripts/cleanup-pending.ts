import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const prisma = new PrismaClient({
    adapter: new PrismaBetterSqlite3({
      url: process.env.DATABASE_URL ?? "file:./dev.db",
    }),
  });
  const result = await prisma.integrationAccount.deleteMany({
    where: {
      status: "AWAITING_CONFIG",
      externalAccountId: { startsWith: "pending:" },
    },
  });
  console.log(`Removed ${result.count} pending row(s).`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
