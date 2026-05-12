import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });

  // Pega campanhas sem nenhum log — cria entry inicial usando o status
  // atual + statusChangedAt como timestamp.
  const campaigns = await prisma.campaign.findMany({
    where: { statusLogs: { none: {} } },
    select: { id: true, status: true, statusChangedAt: true, name: true },
  });

  console.log(`${campaigns.length} campanha(s) sem log inicial — criando.`);

  for (const c of campaigns) {
    await prisma.campaignStatusLog.create({
      data: {
        campaignId: c.id,
        status: c.status,
        enteredAt: c.statusChangedAt,
      },
    });
    console.log(`  · ${c.name} (${c.status} @ ${c.statusChangedAt.toISOString()})`);
  }

  console.log("Pronto.");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
