-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "scope" TEXT,
    "expires" TIMESTAMP(3),
    "accessToken" TEXT NOT NULL,
    "userId" BIGINT,
    "firstName" TEXT,
    "lastName" TEXT,
    "email" TEXT,
    "accountOwner" BOOLEAN NOT NULL DEFAULT false,
    "locale" TEXT,
    "collaborator" BOOLEAN DEFAULT false,
    "emailVerified" BOOLEAN DEFAULT false,
    "refreshToken" TEXT,
    "refreshTokenExpires" TIMESTAMP(3),

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityEvent" (
    "eventId" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "clientId" TEXT,
    "customerId" TEXT,
    "customerIdVerified" BOOLEAN NOT NULL DEFAULT false,
    "eventName" TEXT NOT NULL,
    "pageUrl" TEXT,
    "productId" TEXT,
    "quantity" INTEGER,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityEvent_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "CustomerIdentityGrant" (
    "id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "CustomerIdentityGrant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ActivityEvent_shop_occurredAt_idx" ON "ActivityEvent"("shop", "occurredAt");

-- CreateIndex
CREATE INDEX "ActivityEvent_clientId_occurredAt_idx" ON "ActivityEvent"("clientId", "occurredAt");

-- CreateIndex
CREATE INDEX "ActivityEvent_eventName_idx" ON "ActivityEvent"("eventName");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerIdentityGrant_tokenHash_key" ON "CustomerIdentityGrant"("tokenHash");

-- CreateIndex
CREATE INDEX "CustomerIdentityGrant_shop_customerId_idx" ON "CustomerIdentityGrant"("shop", "customerId");

-- CreateIndex
CREATE INDEX "CustomerIdentityGrant_expiresAt_idx" ON "CustomerIdentityGrant"("expiresAt");

