import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

const url = process.env.DATABASE_URL ?? "file:./dev.db";
const adapter = new PrismaBetterSqlite3({ url });
const prisma = new PrismaClient({ adapter });

const DEMO_EMAIL = "demo@ecomerceg.app";
const DEMO_PASSWORD = "demo1234";

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // Demo user é OWNER da própria Account (mesmo padrão do signup).
  const existing = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (!existing) {
    const account = await prisma.account.create({ data: { name: "Demo Bruen" } });
    await prisma.user.create({
      data: {
        email: DEMO_EMAIL,
        name: "Demo Bruen",
        passwordHash,
        accountId: account.id,
        role: "OWNER",
      },
    });
  }

  console.log("✔ Seed pronto.");
  console.log(`  Usuário demo: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  console.log("  Sem dados sintéticos — conecte uma conta ML real e clique 'Sincronizar'.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
