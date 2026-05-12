-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DailyItemMetric" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "externalItemId" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "grossSales" REAL NOT NULL DEFAULT 0,
    "unitsSold" INTEGER NOT NULL DEFAULT 0,
    "ordersCount" INTEGER NOT NULL DEFAULT 0,
    "visits" INTEGER NOT NULL DEFAULT 0,
    "cancelledSales" REAL NOT NULL DEFAULT 0,
    "cancelledUnits" INTEGER NOT NULL DEFAULT 0,
    "cancelledOrdersCount" INTEGER NOT NULL DEFAULT 0,
    "partiallyRefundedSales" REAL NOT NULL DEFAULT 0,
    "partiallyRefundedUnits" INTEGER NOT NULL DEFAULT 0,
    "partiallyRefundedOrdersCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "DailyItemMetric_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "IntegrationAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DailyItemMetric_accountId_externalItemId_fkey" FOREIGN KEY ("accountId", "externalItemId") REFERENCES "MlItem" ("accountId", "externalItemId") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_DailyItemMetric" ("accountId", "cancelledOrdersCount", "cancelledSales", "cancelledUnits", "date", "externalItemId", "grossSales", "id", "ordersCount", "unitsSold", "visits") SELECT "accountId", "cancelledOrdersCount", "cancelledSales", "cancelledUnits", "date", "externalItemId", "grossSales", "id", "ordersCount", "unitsSold", "visits" FROM "DailyItemMetric";
DROP TABLE "DailyItemMetric";
ALTER TABLE "new_DailyItemMetric" RENAME TO "DailyItemMetric";
CREATE INDEX "DailyItemMetric_accountId_date_idx" ON "DailyItemMetric"("accountId", "date");
CREATE INDEX "DailyItemMetric_accountId_externalItemId_idx" ON "DailyItemMetric"("accountId", "externalItemId");
CREATE UNIQUE INDEX "DailyItemMetric_accountId_externalItemId_date_key" ON "DailyItemMetric"("accountId", "externalItemId", "date");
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
    "partiallyRefundedSales" REAL NOT NULL DEFAULT 0,
    "partiallyRefundedUnits" INTEGER NOT NULL DEFAULT 0,
    "partiallyRefundedOrdersCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "DailyMetric_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "IntegrationAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_DailyMetric" ("accountId", "cancelledOrdersCount", "cancelledSales", "cancelledUnits", "date", "grossSales", "id", "ordersCount", "sku", "unitsSold", "visits") SELECT "accountId", "cancelledOrdersCount", "cancelledSales", "cancelledUnits", "date", "grossSales", "id", "ordersCount", "sku", "unitsSold", "visits" FROM "DailyMetric";
DROP TABLE "DailyMetric";
ALTER TABLE "new_DailyMetric" RENAME TO "DailyMetric";
CREATE INDEX "DailyMetric_accountId_date_idx" ON "DailyMetric"("accountId", "date");
CREATE INDEX "DailyMetric_sku_idx" ON "DailyMetric"("sku");
CREATE UNIQUE INDEX "DailyMetric_accountId_date_sku_key" ON "DailyMetric"("accountId", "date", "sku");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
