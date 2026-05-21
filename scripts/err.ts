import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
const url = (process.env.DATABASE_URL ?? "file:./dev.db").replace(/^file:/, "");
const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
(async () => {
  const item = await prisma.campaignItem.findFirst({
    where: { sku: "12" },
    include: {
      ads: {
        where: { marketplace: "MERCADO_LIVRE", accountId: { not: null } },
        include: { account: { select: { label: true } } },
      },
    },
  });
  if (!item) return;
  for (const ad of item.ads) {
    console.log("==", ad.account?.label, "==");
    console.log("title:", ad.title);
    console.log("mlExternalItemId:", ad.mlExternalItemId);
    console.log("mlLastError:", ad.mlLastError);
    console.log();
  }
})().catch(console.error).finally(() => process.exit(0));
