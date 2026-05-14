-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Campaign" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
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
    CONSTRAINT "Campaign_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Campaign" ("createdAt", "endDate", "id", "lastAnalyzedAt", "name", "notes", "productFamily", "startDate", "status", "statusChangedAt", "type", "updatedAt", "userId") SELECT "createdAt", "endDate", "id", "lastAnalyzedAt", "name", "notes", "productFamily", "startDate", "status", "statusChangedAt", "type", "updatedAt", "userId" FROM "Campaign";
DROP TABLE "Campaign";
ALTER TABLE "new_Campaign" RENAME TO "Campaign";
CREATE INDEX "Campaign_userId_type_status_idx" ON "Campaign"("userId", "type", "status");
CREATE INDEX "Campaign_userId_startDate_endDate_idx" ON "Campaign"("userId", "startDate", "endDate");
CREATE TABLE "new_Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'em_andamento',
    "statusChangedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Project_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Project" ("createdAt", "id", "name", "status", "statusChangedAt", "type", "updatedAt", "userId") SELECT "createdAt", "id", "name", "status", "statusChangedAt", "type", "updatedAt", "userId" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
CREATE INDEX "Project_userId_type_status_idx" ON "Project"("userId", "type", "status");
CREATE UNIQUE INDEX "Project_userId_type_name_key" ON "Project"("userId", "type", "name");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- Migra rows existentes em "em_aberto" para "em_andamento" (gestor removeu
-- esse status do fluxo). Status logs históricos também são reescritos pra
-- evitar render de label inexistente — a fidelidade do histórico antigo é
-- aceitável dado que ainda não foi pra prod.
UPDATE "Campaign" SET "status" = 'em_andamento' WHERE "status" = 'em_aberto';
UPDATE "CampaignStatusLog" SET "status" = 'em_andamento' WHERE "status" = 'em_aberto';
UPDATE "Project" SET "status" = 'em_andamento' WHERE "status" = 'em_aberto';
UPDATE "ProjectStatusLog" SET "status" = 'em_andamento' WHERE "status" = 'em_aberto';
