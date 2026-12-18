import { createRequire } from "node:module";

const require = createRequire(
  new URL("../apps/api/package.json", import.meta.url),
);
const { MongoClient } =
  require("mongodb") as typeof import("../apps/api/node_modules/mongodb");

export default async function teardown() {
  const name = process.env.MVP_BROWSER_DATABASE;
  if (!name || !/^browser_[a-f0-9]{32}_test$/.test(name)) return;
  const client = new MongoClient("mongodb://127.0.0.1:27017");
  try {
    await client.connect();
    await client.db(name).dropDatabase();
  } finally {
    await client.close();
  }
}
