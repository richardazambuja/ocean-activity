import process from "node:process";
import { build } from "esbuild";
import ts from "typescript";
import { readFile, writeFile, mkdir, mkdtemp } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";

const clientOnly = process.argv.includes("--client-only");
if (!clientOnly) {
  if (!process.env.OCEAN_PREVIEW_BACKUP)
    throw new Error(
      "Informe OCEAN_PREVIEW_BACKUP com o caminho de um backup local .dump. Não há conexão com produção.",
    );
  const dir = await mkdtemp(join(tmpdir(), "ocean-visual-snapshot-"));
  const database = join(dir, "snapshot.sqlite");
  const schema = (await readFile("prisma/schema.prisma", "utf8")).replace(
    'url      = "file:dev.sqlite"',
    `url      = "file:${database}"`,
  );
  await writeFile(join(dir, "schema.prisma"), schema);
  execFileSync(
    process.execPath,
    [
      "node_modules/prisma/build/index.js",
      "db",
      "push",
      "--schema",
      join(dir, "schema.prisma"),
      "--skip-generate",
    ],
    { stdio: "pipe" },
  );
  // pg_restore only extracts these four tables. Sessions, credentials and grants
  // are never restored or serialized into browser assets or evidence.
  const pgRestore =
    process.env.OCEAN_PREVIEW_PG_RESTORE ||
    "/usr/lib/postgresql/18/bin/pg_restore";
  for (const table of [
    "ActivityEvent",
    "PersistentCart",
    "CartDraftAttempt",
    "CartControl",
  ]) {
    execFileSync(pgRestore, [
      "--data-only",
      `--table=${table}`,
      `--file=${join(dir, table + ".sql")}`,
      process.env.OCEAN_PREVIEW_BACKUP,
    ]);
  }
  execFileSync(
    "python3",
    [
      "-c",
      String.raw`
import sys,re,sqlite3,datetime,json
from pathlib import Path
folder=Path(sys.argv[1]);db=sqlite3.connect(str(folder/'snapshot.sqlite'))
tables=['ActivityEvent','PersistentCart','CartDraftAttempt','CartControl'];counts={}
def unescape(s):
 return re.sub(r'\\([\\tnr])',lambda m:{'t':'\t','n':'\n','r':'\r','\\':'\\'}[m[1]],s)
for table in tables:
 source=(folder/(table+'.sql')).read_text();active=False;fields=[]
 types={r[1]:r[2] for r in db.execute('PRAGMA table_info("'+table+'")')}
 for line in source.splitlines():
  if line.startswith('COPY '):
   fields=[f.strip().strip('"') for f in line.split(' (',1)[1].split(') FROM',1)[0].split(',')];active=True;continue
  if not active:continue
  if line==r'\.':break
  values=[]
  for field,value in zip(fields,line.split('\t')):
   if value==r'\N':values.append(None);continue
   value=unescape(value);kind=types[field].upper()
   if kind=='DATETIME':value=int(datetime.datetime.fromisoformat(value).timestamp()*1000)
   elif kind=='BOOLEAN':value=int(value=='t')
   elif kind in ['INTEGER','BIGINT']:value=int(value)
   values.append(value)
  db.execute('INSERT INTO "'+table+'" ('+','.join('"'+f+'"' for f in fields)+') VALUES ('+','.join('?' for f in fields)+')',values)
 db.commit();counts[table]=db.execute('SELECT COUNT(*) FROM "'+table+'"').fetchone()[0]
print(json.dumps({'snapshotTables':counts}))
`,
      dir,
    ],
    { stdio: "inherit" },
  );
  process.env.OCEAN_PREVIEW_DB = `file:${database}`;
  process.env.OCEAN_PREVIEW_SHOP ||= "mrdvrf-6a.myshopify.com";
  process.env.OCEAN_CART_ENABLED = "false";
  process.env.OCEAN_CART_DRAFT_ENABLED = "false";
  process.env.OCEAN_CART_AUDIENCE = "b2b";
}
const cache = "node_modules/.cache/ocean-visual";
await mkdir(cache, { recursive: true });
// Strip server exports only in this preview's browser build. Application source
// keeps all real loaders, actions, authentication and permission checks intact.
await build({
  entryPoints: ["scripts/ocean-preview-client.tsx"],
  outfile: cache + "/client.js",
  bundle: true,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "preview-route-views",
      setup(builder) {
        builder.onLoad(
          { filter: /app\/routes\/app[.].*[.]tsx$/ },
          async ({ path }) => {
            const source = await readFile(path, "utf8");
            const transformed = ts.transpileModule(source, {
              compilerOptions: {
                jsx: ts.JsxEmit.ReactJSX,
                target: ts.ScriptTarget.ES2022,
                module: ts.ModuleKind.ESNext,
              },
              transformers: {
                before: [
                  () => (file) =>
                    ts.factory.updateSourceFile(
                      file,
                      file.statements.filter((node) => {
                        if (
                          ts.isFunctionDeclaration(node) &&
                          ["loader", "action"].includes(node.name?.text)
                        )
                          return false;
                        if (ts.isExportDeclaration(node)) return false;
                        if (
                          ts.isVariableStatement(node) &&
                          node.declarationList.declarations.some((d) =>
                            ["shouldRevalidate", "headers"].includes(
                              d.name.getText(file),
                            ),
                          )
                        )
                          return false;
                        if (
                          ts.isImportDeclaration(node) &&
                          (node.moduleSpecifier.text.includes(".server") ||
                            node.moduleSpecifier.text.endsWith("/domain") ||
                            /\.\/app\.carrinhos$/.test(
                              node.moduleSpecifier.text,
                            ))
                        )
                          return false;
                        return true;
                      }),
                    ),
                ],
              },
            });
            return {
              contents: transformed.outputText,
              loader: "js",
              resolveDir: resolve("app/routes"),
            };
          },
        );
      },
    },
  ],
});
if (!clientOnly) {
  await build({
    entryPoints: ["scripts/ocean-preview-server.ts"],
    outfile: cache + "/server.mjs",
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    jsx: "automatic",
    plugins: [
      {
        name: "offline-preview-boundaries",
        setup(builder) {
          builder.onResolve({ filter: /\/shopify\.server$/ }, () => ({
            path: resolve("tests/fixtures/visual-shopify.ts"),
          }));
          builder.onResolve({ filter: /\/db\.server$/ }, () => ({
            path: resolve("tests/fixtures/db.ts"),
          }));
        },
      },
    ],
  });
  await import("../" + cache + "/server.mjs");
}
