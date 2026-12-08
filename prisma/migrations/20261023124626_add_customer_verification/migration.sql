-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ActivityEvent" (
    "eventId" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "clientId" TEXT,
    "customerId" TEXT,
    "customerIdVerified" BOOLEAN NOT NULL DEFAULT false,
    "eventName" TEXT NOT NULL,
    "pageUrl" TEXT,
    "productId" TEXT,
    "quantity" INTEGER,
    "occurredAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_ActivityEvent" ("clientId", "createdAt", "customerId", "eventId", "eventName", "occurredAt", "pageUrl", "productId", "quantity", "shop") SELECT "clientId", "createdAt", "customerId", "eventId", "eventName", "occurredAt", "pageUrl", "productId", "quantity", "shop" FROM "ActivityEvent";
DROP TABLE "ActivityEvent";
ALTER TABLE "new_ActivityEvent" RENAME TO "ActivityEvent";
CREATE INDEX "ActivityEvent_shop_occurredAt_idx" ON "ActivityEvent"("shop", "occurredAt");
CREATE INDEX "ActivityEvent_clientId_occurredAt_idx" ON "ActivityEvent"("clientId", "occurredAt");
CREATE INDEX "ActivityEvent_eventName_idx" ON "ActivityEvent"("eventName");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
