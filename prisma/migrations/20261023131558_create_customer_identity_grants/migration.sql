-- CreateTable
CREATE TABLE "CustomerIdentityGrant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomerIdentityGrant_tokenHash_key" ON "CustomerIdentityGrant"("tokenHash");

-- CreateIndex
CREATE INDEX "CustomerIdentityGrant_shop_customerId_idx" ON "CustomerIdentityGrant"("shop", "customerId");

-- CreateIndex
CREATE INDEX "CustomerIdentityGrant_expiresAt_idx" ON "CustomerIdentityGrant"("expiresAt");
