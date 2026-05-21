-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CampaignItemAd" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaignItemId" TEXT NOT NULL,
    "marketplace" TEXT NOT NULL,
    "accountId" TEXT,
    "title" TEXT,
    "titleOverride" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "descriptionOverride" BOOLEAN NOT NULL DEFAULT false,
    "categoryId" TEXT,
    "categoryPath" TEXT,
    "categoryOverride" BOOLEAN NOT NULL DEFAULT false,
    "attributesJson" TEXT,
    "attributesOverride" BOOLEAN NOT NULL DEFAULT false,
    "packagingJson" TEXT,
    "packagingOverride" BOOLEAN NOT NULL DEFAULT false,
    "condition" TEXT,
    "conditionOverride" BOOLEAN NOT NULL DEFAULT false,
    "listingTypeId" TEXT,
    "listingTypeOverride" BOOLEAN NOT NULL DEFAULT false,
    "shippingJson" TEXT,
    "shippingOverride" BOOLEAN NOT NULL DEFAULT false,
    "videoId" TEXT,
    "videoOverride" BOOLEAN NOT NULL DEFAULT false,
    "picturesJson" TEXT,
    "picturesOverride" BOOLEAN NOT NULL DEFAULT false,
    "salePrice" REAL,
    "salePriceOverride" BOOLEAN NOT NULL DEFAULT false,
    "promoPrice" REAL,
    "promoPriceOverride" BOOLEAN NOT NULL DEFAULT false,
    "taxPercent" REAL,
    "taxPercentOverride" BOOLEAN NOT NULL DEFAULT false,
    "warrantyType" TEXT,
    "warrantyTypeOverride" BOOLEAN NOT NULL DEFAULT false,
    "warrantyTimeValue" INTEGER,
    "warrantyTimeUnit" TEXT,
    "warrantyTimeOverride" BOOLEAN NOT NULL DEFAULT false,
    "manualShippingCost" REAL,
    "manualShippingCostOverride" BOOLEAN NOT NULL DEFAULT false,
    "mlExternalItemId" TEXT,
    "mlPermalink" TEXT,
    "mlPublishedAt" DATETIME,
    "mlStatus" TEXT,
    "mlLastError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CampaignItemAd_campaignItemId_fkey" FOREIGN KEY ("campaignItemId") REFERENCES "CampaignItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CampaignItemAd_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "IntegrationAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CampaignItemAd" ("accountId", "attributesJson", "attributesOverride", "campaignItemId", "categoryId", "categoryOverride", "categoryPath", "condition", "conditionOverride", "createdAt", "description", "descriptionOverride", "id", "listingTypeId", "listingTypeOverride", "manualShippingCost", "manualShippingCostOverride", "marketplace", "mlExternalItemId", "mlLastError", "mlPermalink", "mlPublishedAt", "mlStatus", "packagingJson", "packagingOverride", "picturesJson", "picturesOverride", "promoPrice", "promoPriceOverride", "salePrice", "salePriceOverride", "shippingJson", "shippingOverride", "taxPercent", "taxPercentOverride", "title", "titleOverride", "updatedAt", "videoId", "videoOverride") SELECT "accountId", "attributesJson", "attributesOverride", "campaignItemId", "categoryId", "categoryOverride", "categoryPath", "condition", "conditionOverride", "createdAt", "description", "descriptionOverride", "id", "listingTypeId", "listingTypeOverride", "manualShippingCost", "manualShippingCostOverride", "marketplace", "mlExternalItemId", "mlLastError", "mlPermalink", "mlPublishedAt", "mlStatus", "packagingJson", "packagingOverride", "picturesJson", "picturesOverride", "promoPrice", "promoPriceOverride", "salePrice", "salePriceOverride", "shippingJson", "shippingOverride", "taxPercent", "taxPercentOverride", "title", "titleOverride", "updatedAt", "videoId", "videoOverride" FROM "CampaignItemAd";
DROP TABLE "CampaignItemAd";
ALTER TABLE "new_CampaignItemAd" RENAME TO "CampaignItemAd";
CREATE INDEX "CampaignItemAd_campaignItemId_idx" ON "CampaignItemAd"("campaignItemId");
CREATE INDEX "CampaignItemAd_accountId_idx" ON "CampaignItemAd"("accountId");
CREATE UNIQUE INDEX "CampaignItemAd_campaignItemId_marketplace_accountId_key" ON "CampaignItemAd"("campaignItemId", "marketplace", "accountId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
