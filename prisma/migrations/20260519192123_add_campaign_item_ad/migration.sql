-- CreateTable
CREATE TABLE "CampaignItemAd" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaignItemId" TEXT NOT NULL,
    "marketplace" TEXT NOT NULL,
    "accountId" TEXT,
    "title" TEXT,
    "titleOverride" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "descriptionOverride" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CampaignItemAd_campaignItemId_fkey" FOREIGN KEY ("campaignItemId") REFERENCES "CampaignItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CampaignItemAd_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "IntegrationAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CampaignItemAd_campaignItemId_idx" ON "CampaignItemAd"("campaignItemId");

-- CreateIndex
CREATE INDEX "CampaignItemAd_accountId_idx" ON "CampaignItemAd"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignItemAd_campaignItemId_marketplace_accountId_key" ON "CampaignItemAd"("campaignItemId", "marketplace", "accountId");
