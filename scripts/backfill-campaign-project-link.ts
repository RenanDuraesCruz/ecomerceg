import "dotenv/config";
import { prisma } from "../src/lib/prisma";

// Linka CampaignItem.projectItemId via match (campaign.projectId, sku).
// Idempotente — só linka rows onde projectItemId está null.

async function main() {
  const rows = await prisma.campaignItem.findMany({
    where: { projectItemId: null },
    select: {
      id: true,
      sku: true,
      campaign: { select: { projectId: true } },
    },
  });
  let linked = 0;
  let skipped = 0;
  for (const r of rows) {
    if (!r.campaign.projectId) {
      skipped += 1;
      continue;
    }
    const pi = await prisma.projectItem.findFirst({
      where: { projectId: r.campaign.projectId, sku: r.sku },
      select: { id: true },
    });
    if (!pi) {
      skipped += 1;
      continue;
    }
    await prisma.campaignItem.update({
      where: { id: r.id },
      data: { projectItemId: pi.id },
    });
    linked += 1;
  }
  console.log(
    `Backfill done: ${linked} linkados, ${skipped} sem match, total ${rows.length}.`,
  );
}

main().finally(() => prisma.$disconnect());
