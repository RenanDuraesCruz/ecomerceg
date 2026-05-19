import "dotenv/config";
import { prisma } from "../src/lib/prisma";

async function main() {
  const p = await prisma.tinyProduct.findFirst({
    select: { raw: true, sku: true, name: true, externalId: true },
  });
  if (!p?.raw) {
    console.log("nenhum produto encontrado");
    return;
  }
  console.log(`SKU: ${p.sku} · externalId: ${p.externalId}`);
  console.log(JSON.stringify(JSON.parse(p.raw), null, 2));
}

main().finally(() => prisma.$disconnect());
