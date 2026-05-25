-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "email" TEXT,
    "name" TEXT,
    "permissionsJson" TEXT NOT NULL DEFAULT '{}',
    "linkedSellerId" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "acceptedAt" DATETIME,
    "acceptedUserId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Invitation_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Invitation_linkedSellerId_fkey" FOREIGN KEY ("linkedSellerId") REFERENCES "Seller" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invitation_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Invitation_acceptedUserId_fkey" FOREIGN KEY ("acceptedUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Campaign" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'ANUNCIOS',
    "name" TEXT NOT NULL,
    "productFamily" TEXT,
    "status" TEXT NOT NULL DEFAULT 'em_andamento',
    "statusChangedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME,
    "lastAnalyzedAt" DATETIME,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "projectId" TEXT,
    CONSTRAINT "Campaign_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Campaign_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Campaign_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Campaign" ("createdAt", "endDate", "id", "lastAnalyzedAt", "name", "notes", "productFamily", "projectId", "startDate", "status", "statusChangedAt", "type", "updatedAt", "userId") SELECT "createdAt", "endDate", "id", "lastAnalyzedAt", "name", "notes", "productFamily", "projectId", "startDate", "status", "statusChangedAt", "type", "updatedAt", "userId" FROM "Campaign";
DROP TABLE "Campaign";
ALTER TABLE "new_Campaign" RENAME TO "Campaign";
CREATE INDEX "Campaign_userId_type_status_idx" ON "Campaign"("userId", "type", "status");
CREATE INDEX "Campaign_userId_startDate_endDate_idx" ON "Campaign"("userId", "startDate", "endDate");
CREATE INDEX "Campaign_accountId_type_status_idx" ON "Campaign"("accountId", "type", "status");
CREATE INDEX "Campaign_accountId_startDate_endDate_idx" ON "Campaign"("accountId", "startDate", "endDate");
CREATE INDEX "Campaign_projectId_idx" ON "Campaign"("projectId");
CREATE TABLE "new_IntegrationAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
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
    "webhookToken" TEXT,
    "webhookLastAt" DATETIME,
    "webhookLastEvent" TEXT,
    "webhookCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "IntegrationAccount_responsibleSellerId_fkey" FOREIGN KEY ("responsibleSellerId") REFERENCES "Seller" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "IntegrationAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IntegrationAccount_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_IntegrationAccount" ("accessToken", "createdAt", "externalAccountId", "id", "label", "lastSyncAt", "lastSyncError", "oauthCodeVerifier", "oauthState", "provider", "refreshToken", "responsibleSellerId", "scope", "status", "tokenExpiresAt", "updatedAt", "userId", "webhookCount", "webhookLastAt", "webhookLastEvent", "webhookToken") SELECT "accessToken", "createdAt", "externalAccountId", "id", "label", "lastSyncAt", "lastSyncError", "oauthCodeVerifier", "oauthState", "provider", "refreshToken", "responsibleSellerId", "scope", "status", "tokenExpiresAt", "updatedAt", "userId", "webhookCount", "webhookLastAt", "webhookLastEvent", "webhookToken" FROM "IntegrationAccount";
DROP TABLE "IntegrationAccount";
ALTER TABLE "new_IntegrationAccount" RENAME TO "IntegrationAccount";
CREATE INDEX "IntegrationAccount_userId_provider_idx" ON "IntegrationAccount"("userId", "provider");
CREATE INDEX "IntegrationAccount_accountId_provider_idx" ON "IntegrationAccount"("accountId", "provider");
CREATE INDEX "IntegrationAccount_responsibleSellerId_idx" ON "IntegrationAccount"("responsibleSellerId");
CREATE INDEX "IntegrationAccount_webhookToken_idx" ON "IntegrationAccount"("webhookToken");
CREATE UNIQUE INDEX "IntegrationAccount_userId_provider_externalAccountId_key" ON "IntegrationAccount"("userId", "provider", "externalAccountId");
CREATE TABLE "new_Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'em_aberto',
    "statusChangedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "parentProjectId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Project_parentProjectId_fkey" FOREIGN KEY ("parentProjectId") REFERENCES "Project" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Project_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Project_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Project" ("createdAt", "id", "name", "parentProjectId", "status", "statusChangedAt", "type", "updatedAt", "userId") SELECT "createdAt", "id", "name", "parentProjectId", "status", "statusChangedAt", "type", "updatedAt", "userId" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
CREATE INDEX "Project_userId_type_status_idx" ON "Project"("userId", "type", "status");
CREATE INDEX "Project_accountId_type_status_idx" ON "Project"("accountId", "type", "status");
CREATE INDEX "Project_parentProjectId_idx" ON "Project"("parentProjectId");
CREATE UNIQUE INDEX "Project_userId_type_name_key" ON "Project"("userId", "type", "name");
CREATE TABLE "new_Seller" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Seller_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Seller_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Seller" ("active", "createdAt", "id", "name", "updatedAt", "userId") SELECT "active", "createdAt", "id", "name", "updatedAt", "userId" FROM "Seller";
DROP TABLE "Seller";
ALTER TABLE "new_Seller" RENAME TO "Seller";
CREATE INDEX "Seller_userId_idx" ON "Seller"("userId");
CREATE INDEX "Seller_accountId_idx" ON "Seller"("accountId");
CREATE UNIQUE INDEX "Seller_userId_name_key" ON "Seller"("userId", "name");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "passwordHash" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "accountId" TEXT,
    "role" TEXT NOT NULL DEFAULT 'OWNER',
    "permissionsJson" TEXT NOT NULL DEFAULT '{}',
    "linkedSellerId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "User_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "User_linkedSellerId_fkey" FOREIGN KEY ("linkedSellerId") REFERENCES "Seller" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_User" ("createdAt", "email", "id", "name", "passwordHash", "updatedAt") SELECT "createdAt", "email", "id", "name", "passwordHash", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_token_key" ON "Invitation"("token");

-- CreateIndex
CREATE INDEX "Invitation_accountId_idx" ON "Invitation"("accountId");

-- CreateIndex
CREATE INDEX "Invitation_token_idx" ON "Invitation"("token");
