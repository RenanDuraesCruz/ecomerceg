-- CreateTable
CREATE TABLE "TinyWebhookEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventType" TEXT NOT NULL,
    "productExternalId" TEXT,
    "sku" TEXT,
    "productName" TEXT,
    "saldo" INTEGER,
    "delta" INTEGER,
    "raw" TEXT NOT NULL,
    CONSTRAINT "TinyWebhookEvent_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "IntegrationAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "TinyWebhookEvent_accountId_receivedAt_idx" ON "TinyWebhookEvent"("accountId", "receivedAt");
