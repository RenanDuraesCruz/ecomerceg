import "dotenv/config";
import { startOfDay, subDays } from "date-fns";
import bcrypt from "bcryptjs";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

const url = process.env.DATABASE_URL ?? "file:./dev.db";
const adapter = new PrismaBetterSqlite3({ url });
const prisma = new PrismaClient({ adapter });

const DEMO_EMAIL = "demo@ecomerceg.app";
const DEMO_PASSWORD = "demo1234";

// Deterministic pseudo-random so the chart looks the same across reruns.
function rand(seed: number) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: {},
    create: {
      email: DEMO_EMAIL,
      name: "Demo Bruen",
      passwordHash,
    },
  });

  const account = await prisma.integrationAccount.upsert({
    where: {
      userId_provider_externalAccountId: {
        userId: user.id,
        provider: "MERCADO_LIVRE",
        externalAccountId: "demo-ml-001",
      },
    },
    update: { status: "CONNECTED" },
    create: {
      userId: user.id,
      provider: "MERCADO_LIVRE",
      status: "CONNECTED",
      label: "Loja Demo ML",
      externalAccountId: "demo-ml-001",
      lastSyncAt: new Date(),
    },
  });

  // Wipe existing demo metrics so the seed is idempotent.
  await prisma.dailyMetric.deleteMany({ where: { accountId: account.id } });

  const today = startOfDay(new Date());
  const metrics = [];
  // 90 days of mock data so all period presets (incl. 30d + comparison) have data.
  for (let i = 0; i < 90; i++) {
    const date = subDays(today, i);
    const r1 = rand(i + 1);
    const r2 = rand(i + 100);
    const r3 = rand(i + 200);

    const ordersCount = Math.round(8 + r1 * 22); // 8..30
    const unitsSold = Math.round(ordersCount * (1 + r2 * 0.6)); // 1..1.6 itens/pedido
    const avgUnitPrice = 70 + r3 * 130; // R$70..R$200
    const grossSales = Number((unitsSold * avgUnitPrice).toFixed(2));
    const visits = Math.round(ordersCount / (0.015 + r2 * 0.04)); // conv 1.5%..5.5%

    metrics.push({
      accountId: account.id,
      date,
      sku: null as string | null,
      grossSales,
      unitsSold,
      ordersCount,
      visits,
    });
  }

  await prisma.dailyMetric.createMany({ data: metrics });

  console.log("✔ Seed pronto.");
  console.log(`  Usuário demo: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  console.log(`  Conta ML: ${account.label} (${account.externalAccountId})`);
  console.log(`  ${metrics.length} dias de DailyMetric criados.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
