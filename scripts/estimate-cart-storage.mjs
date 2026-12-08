import process from "node:process";
import { Buffer } from "node:buffer";
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const url = new URL(process.env.DATABASE_URL || "file:///invalid");
if (
  url.protocol !== "postgresql:" ||
  url.hostname !== "localhost" ||
  !url.searchParams.get("host")?.startsWith("/tmp/ocean-cart-pg-") ||
  !process.env.CART_TEST_CLIENT
)
  throw new Error(
    "Estimativa permitida somente no PostgreSQL temporário do executor local",
  );
const { PrismaClient } = await import(
  pathToFileURL(process.env.CART_TEST_CLIENT).href
);
const db = new PrismaClient({ datasourceUrl: url.toString() });
const carts = 1000;
const mutations90Days = 30000;
const fixture = Array.from({ length: 20 }, (_, i) => ({
  variantId: String(100000 + i),
  quantity: (i % 4) + 1,
  properties: { banho: "Ouro", lote: String(i) },
  sellingPlan: null,
  title: `Produto fictício ${i} para estimativa de armazenamento`,
  variant: "Dourado",
  sku: (i % 2 ? "INST" : "BR") + (100000 + i),
  price: 2500 + i * 100,
  image: `https://cdn.shopify.com/s/files/1/0000/0001/files/produto-exemplo-${i}.jpg?v=1700000000`,
  origin: i % 2 ? "CHINA" : "BRAZIL",
}));
async function measure(name, days, mutations) {
  await db.$executeRawUnsafe(`CREATE SCHEMA ${name}`);
  for (const table of ["PersistentCart", "CartMutation", "CartControl"])
    await db.$executeRawUnsafe(
      `CREATE TABLE ${name}."${table}" (LIKE public."${table}" INCLUDING ALL)`,
    );
  await db.$executeRawUnsafe(
    `INSERT INTO ${name}."PersistentCart"
    (id,shop,"customerId",generation,version,status,"itemsJson","contentHash","searchText","customerName","companyName","expiresAt")
    SELECT 'c'||lpad(n::text,24,'0'),'storage-fixture.myshopify.com',(10000000+n)::text,
      '00000000-0000-4000-8000-'||lpad(n::text,12,'0'),30,'ACTIVE',$1,repeat(md5(n::text),2),$2,
      'Cliente fictício '||n,'Empresa fictícia '||n,now()+$4::int*interval '1 day'
    FROM generate_series(1,$3::int) n`,
    JSON.stringify(fixture),
    fixture.map((x) => x.sku).join(" "),
    carts,
    days,
  );
  await db.$executeRawUnsafe(
    `INSERT INTO ${name}."CartMutation"
    (id,shop,"customerId","mutationId","requestHash",version,"expiresAt")
    SELECT 'm'||lpad(n::text,24,'0'),'storage-fixture.myshopify.com',(10000000+(n-1)%$2::int+1)::text,
      '11111111-1111-4111-8111-'||lpad(n::text,12,'0'),repeat(md5(n::text),2),(n-1)/$2::int+1,now()+$3::int*interval '1 day'
    FROM generate_series(1,$1::int) n`,
    mutations,
    carts,
    days,
  );
  await db.$executeRawUnsafe(
    `INSERT INTO ${name}."CartControl" (shop,enabled) VALUES ('storage-fixture.myshopify.com',true)`,
  );
  const sizes = {};
  for (const table of ["PersistentCart", "CartMutation", "CartControl"]) {
    await db.$executeRawUnsafe(`VACUUM ANALYZE ${name}."${table}"`);
    const rows = await db.$queryRawUnsafe(
      `SELECT pg_total_relation_size('${name}."${table}"') AS bytes`,
    );
    sizes[table] = Number(rows[0].bytes);
  }
  return {
    retentionDays: days,
    carts,
    mutations,
    tableBytesIncludingIndexes: sizes,
    totalBytes: Object.values(sizes).reduce((sum, n) => sum + n, 0),
  };
}
try {
  const previous = await measure("storage_bench90", 90, mutations90Days);
  const current = await measure(
    "storage_bench7",
    7,
    Math.ceil((mutations90Days * 7) / 90),
  );
  const result = {
    provider: "PostgreSQL local",
    fictitiousDataOnly: true,
    linesPerCart: fixture.length,
    snapshotJsonBytes: Buffer.byteLength(JSON.stringify(fixture)),
    assumption:
      "Mesmo fluxo diário de alterações; 1.000 carrinhos continuam ativos nas duas janelas. Recibos proporcionais à retenção. Não pressupõe que todo carrinho deixe de ser ativo.",
    previous,
    current,
    estimatedReductionPercent:
      (1 - current.totalBytes / previous.totalBytes) * 100,
    limitation:
      "Cenário sintético; não inclui Pixel, WAL, backups, espaço já alocado, fragmentação ou CPU. DELETE libera espaço para reutilização e não garante redução imediata do volume faturado.",
  };
  await writeFile(
    "docs/cart-persistence/evidence/storage-retention7.json",
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(JSON.stringify(result));
} finally {
  await db.$disconnect();
}
