// The DynamoDB store with a fake table in memory. Run from the site root:  npm test
// Guards the bug where articles published with writeFile (JSON saved as a file) could not be read back, so they 404'd.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dynamoStore } from "../lib/store-dynamo.js";

function fakeTable() {
  const items = new Map();
  const doc = {
    async send(cmd) {
      const name = cmd.constructor.name, i = cmd.input;
      if (name === "GetCommand") return { Item: items.get(i.Key.pk) };
      if (name === "PutCommand") { items.set(i.Item.pk, i.Item); return {}; }
      if (name === "DeleteCommand") { items.delete(i.Key.pk); return {}; }
      throw new Error(`fake table: ${name} not handled`);
    },
  };
  return dynamoStore({ table: "t", hashKey: "pk" }, { SITE: "https://example.test", clients: { raw: {}, doc } });
}

test("a published article saved with writeFile can be read back as a record", async () => {
  const store = fakeTable();
  const article = { slug: "x", title: "An article", body_markdown: "Body ".repeat(20) };
  await store.writeFile("articles/x.json", Buffer.from(JSON.stringify(article)), "application/json");
  assert.deepEqual(await store.readRecord("articles/x.json"), article);
  assert.deepEqual(await store.readFile({ pathname: "articles/x.json" }), article);
});

test("records still read normally, and pictures are not read as records", async () => {
  const store = fakeTable();
  await store.writeRecord("admin/a.json", { a: 1 });
  assert.deepEqual(await store.readRecord("admin/a.json"), { a: 1 });
  await store.writeFile("images/p.png", Buffer.from([1, 2, 3]), "image/png");
  assert.equal(await store.readRecord("images/p.png"), null);
  assert.equal(await store.readRecord("missing.json"), null);
});
