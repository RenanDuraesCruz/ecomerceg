-- CreateTable
CREATE TABLE "UserSettings" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "homeShowWelcome" BOOLEAN NOT NULL DEFAULT true,
    "homeShowCalendar" BOOLEAN NOT NULL DEFAULT true,
    "workOnSaturday" BOOLEAN NOT NULL DEFAULT false,
    "workOnSunday" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
