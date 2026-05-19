import "dotenv/config";
import { prisma } from "../src/lib/prisma";

async function main() {
  // Pega o externalId opcionalmente via arg pra inspecionar produto específico.
  const arg = process.argv[2];
  if (arg) {
    const p = await prisma.tinyProduct.findFirst({
      where: { externalId: arg },
      select: { raw: true, sku: true, name: true, externalId: true },
    });
    if (!p?.raw) {
      console.log(`não achei produto ${arg}`);
      return;
    }
    console.log(`SKU: ${p.sku} · externalId: ${p.externalId}`);
    console.log(JSON.stringify(JSON.parse(p.raw), null, 2));
    return;
  }
  // Sem arg: lista 5 produtos por tipo (S/F/K) pra ver estrutura.
  const all = await prisma.tinyProduct.findMany({
    select: { raw: true, sku: true, name: true, externalId: true },
    take: 200,
  });
  const byTipo = new Map<string, typeof all>();
  for (const p of all) {
    if (!p.raw) continue;
    try {
      const r = JSON.parse(p.raw) as { tipo?: string };
      const t = r.tipo ?? "?";
      if (!byTipo.has(t)) byTipo.set(t, []);
      byTipo.get(t)!.push(p);
    } catch {}
  }
  for (const [tipo, list] of byTipo) {
    console.log(`\n=== tipo=${tipo} (${list.length} produtos) ===`);
    for (const p of list.slice(0, 1)) {
      console.log(`SKU: ${p.sku} · externalId: ${p.externalId} · name: ${p.name}`);
    }
  }
}

main().finally(() => prisma.$disconnect());
