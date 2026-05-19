import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { tinyFetch } from "../src/lib/tiny-fetch";

// Pega o detalhe real (com kit/producao) dum produto Tiny. Útil pra descobrir
// a estrutura exata esperada/aceita pelo POST /produtos.
async function main() {
  const externalId = process.argv[2];
  if (!externalId) {
    console.error("uso: npx tsx scripts/inspect-tiny-kit.ts <externalId>");
    process.exit(1);
  }
  const account = await prisma.integrationAccount.findFirst({
    where: { provider: "TINY_ERP", status: "CONNECTED" },
    select: {
      id: true,
      accessToken: true,
      refreshToken: true,
      tokenExpiresAt: true,
    },
  });
  if (!account) {
    console.error("nenhuma conta Tiny CONNECTED");
    process.exit(1);
  }
  const data = await tinyFetch<unknown>(
    account,
    `/produtos/${encodeURIComponent(externalId)}`,
  );
  console.log(JSON.stringify(data, null, 2));
}

main().finally(() => prisma.$disconnect());
