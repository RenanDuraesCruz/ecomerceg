import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const url = (process.env.DATABASE_URL ?? "file:./dev.db").replace(/^file:/, "");
  const adapter = new PrismaBetterSqlite3({ url: `file:${url}` });
  const prisma = new PrismaClient({ adapter });

  const users = await prisma.user.findMany({
    select: {
      email: true,
      role: true,
      accountId: true,
      permissionsJson: true,
      linkedSellerId: true,
      active: true,
    },
  });
  console.log("Users:");
  console.log(JSON.stringify(users, null, 2));

  const accounts = await prisma.account.findMany();
  console.log(`\nAccounts: ${accounts.length}`);
  for (const a of accounts) console.log(`  ${a.id.slice(0, 8)} — ${a.name}`);

  const integrations = await prisma.integrationAccount.findMany({
    select: { id: true, label: true, userId: true, accountId: true, provider: true },
  });
  console.log(`\nIntegrationAccounts: ${integrations.length}`);
  for (const i of integrations)
    console.log(
      `  ${i.label} (${i.provider}) acc=${i.accountId?.slice(0, 8) ?? "null"}`,
    );

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
