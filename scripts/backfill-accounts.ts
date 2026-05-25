// Script one-shot: backfill da migration #1 (accountId nullable) → migration #2
// (accountId obrigatório). Já rodou; mantém arquivo só pra histórico. Os
// `accountId: null` no `where` ficaram inválidos depois da migration #2 — TS
// reclama mas a query nunca seria executada agora.
//
// @ts-nocheck
import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL not set");
  const filename = url.startsWith("file:") ? url.slice("file:".length) : url;
  const adapter = new PrismaBetterSqlite3({ url: `file:${filename}` });
  const prisma = new PrismaClient({ adapter });

  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  console.log(`Found ${users.length} user(s)`);

  for (const user of users) {
    if (user.accountId) {
      console.log(`  ${user.email}: already has accountId ${user.accountId}, skipping`);
      continue;
    }
    const accountName = user.name ?? user.email;
    const account = await prisma.account.create({
      data: { name: accountName },
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { accountId: account.id, role: "OWNER" },
    });
    console.log(`  ${user.email}: created Account ${account.id} (${accountName}) → OWNER`);

    const counts = await prisma.$transaction([
      prisma.integrationAccount.updateMany({
        where: { userId: user.id, accountId: null },
        data: { accountId: account.id },
      }),
      prisma.seller.updateMany({
        where: { userId: user.id, accountId: null },
        data: { accountId: account.id },
      }),
      prisma.campaign.updateMany({
        where: { userId: user.id, accountId: null },
        data: { accountId: account.id },
      }),
      prisma.project.updateMany({
        where: { userId: user.id, accountId: null },
        data: { accountId: account.id },
      }),
    ]);
    console.log(
      `    backfilled: integrationAccounts=${counts[0].count} sellers=${counts[1].count} campaigns=${counts[2].count} projects=${counts[3].count}`,
    );
  }

  const orphans = await Promise.all([
    prisma.user.count({ where: { accountId: null } }),
    prisma.integrationAccount.count({ where: { accountId: null } }),
    prisma.seller.count({ where: { accountId: null } }),
    prisma.campaign.count({ where: { accountId: null } }),
    prisma.project.count({ where: { accountId: null } }),
  ]);
  console.log(
    `\nRemaining null accountId: users=${orphans[0]} integrationAccounts=${orphans[1]} sellers=${orphans[2]} campaigns=${orphans[3]} projects=${orphans[4]}`,
  );

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
