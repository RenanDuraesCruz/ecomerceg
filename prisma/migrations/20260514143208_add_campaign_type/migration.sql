-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Campaign" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'ANUNCIOS',
    "name" TEXT NOT NULL,
    "productFamily" TEXT,
    "status" TEXT NOT NULL DEFAULT 'em_aberto',
    "statusChangedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME,
    "lastAnalyzedAt" DATETIME,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Campaign_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Campaign" ("createdAt", "endDate", "id", "lastAnalyzedAt", "name", "notes", "productFamily", "startDate", "status", "statusChangedAt", "updatedAt", "userId") SELECT "createdAt", "endDate", "id", "lastAnalyzedAt", "name", "notes", "productFamily", "startDate", "status", "statusChangedAt", "updatedAt", "userId" FROM "Campaign";
DROP TABLE "Campaign";
ALTER TABLE "new_Campaign" RENAME TO "Campaign";
CREATE INDEX "Campaign_userId_type_status_idx" ON "Campaign"("userId", "type", "status");
CREATE INDEX "Campaign_userId_startDate_endDate_idx" ON "Campaign"("userId", "startDate", "endDate");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
