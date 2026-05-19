-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ProjectItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProjectItem_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ProjectItem" ("createdAt", "id", "name", "projectId", "sku", "updatedAt") SELECT "createdAt", "id", "name", "projectId", "sku", "updatedAt" FROM "ProjectItem";
DROP TABLE "ProjectItem";
ALTER TABLE "new_ProjectItem" RENAME TO "ProjectItem";
CREATE INDEX "ProjectItem_projectId_idx" ON "ProjectItem"("projectId");
CREATE INDEX "ProjectItem_projectId_sortOrder_idx" ON "ProjectItem"("projectId", "sortOrder");
CREATE INDEX "ProjectItem_sku_idx" ON "ProjectItem"("sku");
CREATE UNIQUE INDEX "ProjectItem_projectId_sku_key" ON "ProjectItem"("projectId", "sku");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
