-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_IntegrationAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AWAITING_CONFIG',
    "label" TEXT NOT NULL,
    "externalAccountId" TEXT,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "tokenExpiresAt" DATETIME,
    "scope" TEXT,
    "oauthState" TEXT,
    "oauthCodeVerifier" TEXT,
    "lastSyncAt" DATETIME,
    "lastSyncError" TEXT,
    "responsibleSellerId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IntegrationAccount_responsibleSellerId_fkey" FOREIGN KEY ("responsibleSellerId") REFERENCES "Seller" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "IntegrationAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_IntegrationAccount" ("accessToken", "createdAt", "externalAccountId", "id", "label", "lastSyncAt", "lastSyncError", "oauthCodeVerifier", "oauthState", "provider", "refreshToken", "scope", "status", "tokenExpiresAt", "updatedAt", "userId") SELECT "accessToken", "createdAt", "externalAccountId", "id", "label", "lastSyncAt", "lastSyncError", "oauthCodeVerifier", "oauthState", "provider", "refreshToken", "scope", "status", "tokenExpiresAt", "updatedAt", "userId" FROM "IntegrationAccount";
DROP TABLE "IntegrationAccount";
ALTER TABLE "new_IntegrationAccount" RENAME TO "IntegrationAccount";
CREATE INDEX "IntegrationAccount_userId_provider_idx" ON "IntegrationAccount"("userId", "provider");
CREATE INDEX "IntegrationAccount_responsibleSellerId_idx" ON "IntegrationAccount"("responsibleSellerId");
CREATE UNIQUE INDEX "IntegrationAccount_userId_provider_externalAccountId_key" ON "IntegrationAccount"("userId", "provider", "externalAccountId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
