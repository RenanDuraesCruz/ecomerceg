-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DailyMetric" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "sku" TEXT,
    "grossSales" REAL NOT NULL DEFAULT 0,
    "unitsSold" INTEGER NOT NULL DEFAULT 0,
    "ordersCount" INTEGER NOT NULL DEFAULT 0,
    "visits" INTEGER NOT NULL DEFAULT 0,
    "cancelledSales" REAL NOT NULL DEFAULT 0,
    "cancelledUnits" INTEGER NOT NULL DEFAULT 0,
    "cancelledOrdersCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "DailyMetric_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "IntegrationAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_DailyMetric" ("accountId", "date", "grossSales", "id", "ordersCount", "sku", "unitsSold", "visits") SELECT "accountId", "date", "grossSales", "id", "ordersCount", "sku", "unitsSold", "visits" FROM "DailyMetric";
DROP TABLE "DailyMetric";
ALTER TABLE "new_DailyMetric" RENAME TO "DailyMetric";
CREATE INDEX "DailyMetric_accountId_date_idx" ON "DailyMetric"("accountId", "date");
CREATE INDEX "DailyMetric_sku_idx" ON "DailyMetric"("sku");
CREATE UNIQUE INDEX "DailyMetric_accountId_date_sku_key" ON "DailyMetric"("accountId", "date", "sku");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
