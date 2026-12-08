CREATE TABLE "CartDraftAttempt" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "shop" TEXT NOT NULL,
 "cartId" TEXT NOT NULL,
 "customerId" TEXT NOT NULL,
 "generation" TEXT NOT NULL,
 "cartVersion" INTEGER NOT NULL,
 "contentHash" TEXT NOT NULL,
 "stage" TEXT NOT NULL DEFAULT 'PREVIEW',
 "actorId" TEXT NOT NULL,
 "previewKey" TEXT NOT NULL,
 "previewHash" TEXT NOT NULL,
 "previewJson" TEXT NOT NULL,
 "previewExpiresAt" TIMESTAMP(3) NOT NULL,
 "draftId" TEXT,
 "draftName" TEXT,
 "draftTotal" INTEGER,
 "message" TEXT NOT NULL DEFAULT '',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "CartDraftAttempt_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "PersistentCart" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "cart_draft_version_key" ON "CartDraftAttempt"("shop", "cartId", "generation", "cartVersion");
CREATE INDEX "CartDraftAttempt_shop_cartId_stage_idx" ON "CartDraftAttempt"("shop", "cartId", "stage");
CREATE INDEX "CartDraftAttempt_shop_customerId_idx" ON "CartDraftAttempt"("shop", "customerId");
CREATE INDEX "CartDraftAttempt_expiresAt_idx" ON "CartDraftAttempt"("expiresAt");
