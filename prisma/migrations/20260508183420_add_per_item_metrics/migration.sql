-- CreateTable
CREATE TABLE "MlItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "externalItemId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "thumbnail" TEXT,
    "permalink" TEXT,
    "status" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MlItem_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "IntegrationAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DailyItemMetric" (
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
    CONSTRAINT "DailyItemMetric_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "IntegrationAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DailyItemMetric_accountId_externalItemId_fkey" FOREIGN KEY ("accountId", "externalItemId") REFERENCES "MlItem" ("accountId", "externalItemId") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "MlItem_accountId_idx" ON "MlItem"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "MlItem_accountId_externalItemId_key" ON "MlItem"("accountId", "externalItemId");

-- CreateIndex
CREATE INDEX "DailyItemMetric_accountId_date_idx" ON "DailyItemMetric"("accountId", "date");

-- CreateIndex
CREATE INDEX "DailyItemMetric_accountId_externalItemId_idx" ON "DailyItemMetric"("accountId", "externalItemId");

-- CreateIndex
CREATE UNIQUE INDEX "DailyItemMetric_accountId_externalItemId_date_key" ON "DailyItemMetric"("accountId", "externalItemId", "date");
