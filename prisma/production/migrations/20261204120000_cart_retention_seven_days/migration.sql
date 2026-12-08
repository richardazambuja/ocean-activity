-- Retention counts from the last actual cart change, never deployment or login time.
UPDATE "PersistentCart" SET "expiresAt" = LEAST("expiresAt", "updatedAt" + INTERVAL '7 days');
UPDATE "CartMutation" SET "expiresAt" = "expiresAt" - INTERVAL '83 days';
UPDATE "CartBinding" SET "expiresAt" = "expiresAt" - INTERVAL '83 days';
UPDATE "CartLifecycle" SET "expiresAt" = "expiresAt" - INTERVAL '83 days';
UPDATE "CartOrderReceipt" SET "expiresAt" = "expiresAt" - INTERVAL '83 days';
