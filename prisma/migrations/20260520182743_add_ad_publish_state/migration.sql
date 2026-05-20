-- AlterTable
ALTER TABLE "CampaignItemAd" ADD COLUMN "mlExternalItemId" TEXT;
ALTER TABLE "CampaignItemAd" ADD COLUMN "mlLastError" TEXT;
ALTER TABLE "CampaignItemAd" ADD COLUMN "mlPermalink" TEXT;
ALTER TABLE "CampaignItemAd" ADD COLUMN "mlPublishedAt" DATETIME;
ALTER TABLE "CampaignItemAd" ADD COLUMN "mlStatus" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CampaignItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaignId" TEXT NOT NULL,
    "projectItemId" TEXT,
    "sku" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "salePrice" REAL NOT NULL,
    "promoPrice" REAL,
    "cost" REAL,
    "availableQuantity" INTEGER NOT NULL DEFAULT 1,
    "externalItemId" TEXT,
    "accountId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CampaignItem_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CampaignItem_projectItemId_fkey" FOREIGN KEY ("projectItemId") REFERENCES "ProjectItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CampaignItem" ("accountId", "campaignId", "cost", "createdAt", "description", "externalItemId", "id", "projectItemId", "promoPrice", "salePrice", "sku", "title", "updatedAt") SELECT "accountId", "campaignId", "cost", "createdAt", "description", "externalItemId", "id", "projectItemId", "promoPrice", "salePrice", "sku", "title", "updatedAt" FROM "CampaignItem";
DROP TABLE "CampaignItem";
ALTER TABLE "new_CampaignItem" RENAME TO "CampaignItem";
CREATE INDEX "CampaignItem_campaignId_idx" ON "CampaignItem"("campaignId");
CREATE INDEX "CampaignItem_sku_idx" ON "CampaignItem"("sku");
CREATE INDEX "CampaignItem_projectItemId_idx" ON "CampaignItem"("projectItemId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
