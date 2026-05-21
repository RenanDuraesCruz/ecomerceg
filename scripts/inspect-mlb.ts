import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { mlFetch } from "../src/lib/ml-fetch";

// Uso: npx tsx scripts/inspect-mlb.ts MLBxxxxxxxxxx
// Lê um anúncio do ML e dumps TODOS os campos relevantes pra entender estrutura.
async function main() {
  const mlbId = process.argv[2];
  if (!mlbId || !mlbId.match(/^MLB\d+$/)) {
    console.log("Uso: npx tsx scripts/inspect-mlb.ts MLBxxxxxxxxxx");
    return;
  }
  const url = (process.env.DATABASE_URL ?? "file:./dev.db").replace(/^file:/, "");
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  const account = await prisma.integrationAccount.findFirst({
    where: { provider: "MERCADO_LIVRE", status: "CONNECTED", externalAccountId: "161150555" },
  });
  if (!account) return;

  const item = await mlFetch<{
    id: string;
    title: string;
    family_name?: string;
    user_product_id?: string;
    category_id: string;
    domain_id?: string;
    catalog_product_id?: string | null;
    catalog_listing?: boolean;
    price: number;
    currency_id: string;
    available_quantity: number;
    listing_type_id: string;
    condition: string;
    status: string;
    sub_status?: string[];
    tags?: string[];
    attributes?: Array<{ id: string; name?: string; value_name?: string; value_id?: string | null }>;
    sale_terms?: unknown[];
    pictures?: Array<{ id: string }>;
    shipping?: unknown;
    permalink?: string;
  }>(account, `/items/${mlbId}`);

  console.log("=== Campos top-level ===");
  console.log("id:", item.id);
  console.log("title:", item.title);
  console.log("family_name:", item.family_name ?? "(ausente)");
  console.log("user_product_id:", item.user_product_id ?? "(ausente)");
  console.log("category_id:", item.category_id);
  console.log("domain_id:", item.domain_id);
  console.log("catalog_product_id:", item.catalog_product_id ?? "(null - non-catalog!)");
  console.log("catalog_listing:", item.catalog_listing);
  console.log("price:", item.price, item.currency_id);
  console.log("listing_type_id:", item.listing_type_id);
  console.log("condition:", item.condition);
  console.log("status:", item.status, "sub_status:", item.sub_status);
  console.log("tags:", item.tags);
  console.log("permalink:", item.permalink);

  console.log("\n=== Attributes ===");
  for (const a of item.attributes ?? []) {
    console.log(`  ${a.id}: "${a.value_name}" (value_id=${a.value_id ?? "—"})`);
  }

  console.log("\n=== Shipping ===");
  console.log(JSON.stringify(item.shipping, null, 2));

  console.log("\n=== JSON completo ===");
  console.log(JSON.stringify(item, null, 2));
}
main().catch(console.error).finally(() => process.exit(0));
