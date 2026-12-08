import type { PrismaClient } from "@prisma/client";
declare global {
  // eslint-disable-next-line no-var
  var oceanRegressionDb: PrismaClient;
}
export default new Proxy({} as PrismaClient, {
  get(_target, key) {
    const value = Reflect.get(globalThis.oceanRegressionDb, key);
    return typeof value === "function"
      ? value.bind(globalThis.oceanRegressionDb)
      : value;
  },
});
