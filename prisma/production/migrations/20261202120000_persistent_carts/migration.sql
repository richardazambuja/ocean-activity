-- CreateTable
CREATE TABLE "PersistentCart" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "generation" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'EMPTY',
    "itemsJson" TEXT NOT NULL DEFAULT '[]',
    "contentHash" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "total" INTEGER NOT NULL DEFAULT 0,
    "brazilTotal" INTEGER NOT NULL DEFAULT 0,
    "chinaTotal" INTEGER NOT NULL DEFAULT 0,
    "pieces" INTEGER NOT NULL DEFAULT 0,
    "models" INTEGER NOT NULL DEFAULT 0,
    "searchText" TEXT NOT NULL DEFAULT '',
    "customerName" TEXT NOT NULL DEFAULT '',
    "companyName" TEXT NOT NULL DEFAULT '',
    "recoveredAt" TIMESTAMP(3),
    "convertedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersistentCart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartBinding" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "generation" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "contentHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartBinding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartMutation" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "mutationId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartMutation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartOrderReceipt" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "generation" TEXT NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartOrderReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartLifecycle" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "generation" TEXT NOT NULL,
    "recoveredAt" TIMESTAMP(3),
    "convertedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartLifecycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartPrivacyRequest" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartPrivacyRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PersistentCart_shop_status_updatedAt_idx" ON "PersistentCart"("shop", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "PersistentCart_expiresAt_idx" ON "PersistentCart"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PersistentCart_shop_customerId_key" ON "PersistentCart"("shop", "customerId");

-- CreateIndex
CREATE INDEX "CartBinding_shop_customerId_idx" ON "CartBinding"("shop", "customerId");

-- CreateIndex
CREATE INDEX "CartBinding_expiresAt_idx" ON "CartBinding"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "CartBinding_shop_customerId_tokenHash_generation_version_key" ON "CartBinding"("shop", "customerId", "tokenHash", "generation", "version");

-- CreateIndex
CREATE INDEX "CartMutation_expiresAt_idx" ON "CartMutation"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "CartMutation_shop_customerId_mutationId_key" ON "CartMutation"("shop", "customerId", "mutationId");

-- CreateIndex
CREATE INDEX "CartOrderReceipt_shop_customerId_idx" ON "CartOrderReceipt"("shop", "customerId");

-- CreateIndex
CREATE INDEX "CartOrderReceipt_expiresAt_idx" ON "CartOrderReceipt"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "CartOrderReceipt_shop_orderId_key" ON "CartOrderReceipt"("shop", "orderId");

-- CreateIndex
CREATE INDEX "CartLifecycle_shop_createdAt_idx" ON "CartLifecycle"("shop", "createdAt");

-- CreateIndex
CREATE INDEX "CartLifecycle_expiresAt_idx" ON "CartLifecycle"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "CartLifecycle_shop_customerId_generation_key" ON "CartLifecycle"("shop", "customerId", "generation");

-- CreateIndex
CREATE INDEX "CartPrivacyRequest_shop_status_idx" ON "CartPrivacyRequest"("shop", "status");

-- CreateIndex
CREATE INDEX "CartPrivacyRequest_expiresAt_idx" ON "CartPrivacyRequest"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "CartPrivacyRequest_shop_requestId_key" ON "CartPrivacyRequest"("shop", "requestId");
