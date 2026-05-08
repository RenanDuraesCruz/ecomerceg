import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const adapter = new PrismaBetterSqlite3({ url });
  const prisma = new PrismaClient({ adapter });

  const accounts = await prisma.integrationAccount.findMany({
    select: {
      id: true,
      label: true,
      provider: true,
      status: true,
      externalAccountId: true,
      lastSyncAt: true,
    },
    orderBy: { createdAt: "asc" },
  });
  for (const a of accounts) {
    console.log(JSON.stringify(a));
  }
  console.log(`Total: ${accounts.length}`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
