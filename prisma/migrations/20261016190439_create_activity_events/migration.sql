-- CreateTable
CREATE TABLE "ActivityEvent" (
    "eventId" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "clientId" TEXT,
    "eventName" TEXT NOT NULL,
    "pageUrl" TEXT,
    "productId" TEXT,
    "quantity" INTEGER,
    "occurredAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "ActivityEvent_shop_occurredAt_idx" ON "ActivityEvent"("shop", "occurredAt");

-- CreateIndex
CREATE INDEX "ActivityEvent_clientId_occurredAt_idx" ON "ActivityEvent"("clientId", "occurredAt");

-- CreateIndex
CREATE INDEX "ActivityEvent_eventName_idx" ON "ActivityEvent"("eventName");
