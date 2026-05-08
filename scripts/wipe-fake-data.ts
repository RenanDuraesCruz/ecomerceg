import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const adapter = new PrismaBetterSqlite3({ url });
  const prisma = new PrismaClient({ adapter });

  // Only the seed's fake account uses this magic externalAccountId — never a real ML user_id.
  const result = await prisma.integrationAccount.deleteMany({
    where: { externalAccountId: "demo-ml-001" },
  });

  console.log(`Removed ${result.count} fake IntegrationAccount(s).`);
  console.log(
    "Cascade deleted Order, OrderItem, and DailyMetric rows tied to those accounts.",
  );

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
