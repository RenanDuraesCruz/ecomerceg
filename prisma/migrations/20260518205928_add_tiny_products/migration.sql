-- AlterTable
ALTER TABLE "IntegrationAccount" ADD COLUMN "webhookToken" TEXT;

-- CreateTable
CREATE TABLE "TinyProduct" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "sku" TEXT,
    "name" TEXT NOT NULL,
    "gtin" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "raw" TEXT,
    "syncedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TinyProduct_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "IntegrationAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "TinyProduct_accountId_name_idx" ON "TinyProduct"("accountId", "name");

-- CreateIndex
CREATE INDEX "TinyProduct_accountId_sku_idx" ON "TinyProduct"("accountId", "sku");

-- CreateIndex
CREATE INDEX "TinyProduct_accountId_gtin_idx" ON "TinyProduct"("accountId", "gtin");

-- CreateIndex
CREATE UNIQUE INDEX "TinyProduct_accountId_externalId_key" ON "TinyProduct"("accountId", "externalId");

-- CreateIndex
CREATE INDEX "IntegrationAccount_webhookToken_idx" ON "IntegrationAccount"("webhookToken");
