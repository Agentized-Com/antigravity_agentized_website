// Amazon DynamoDB version of the site's store (same methods as the Vercel Blob store in lib/runtime.js).
// Used automatically when the Vercel "Amazon DynamoDB" integration is connected to the project: it adds AWS_ROLE_ARN,
// AWS_REGION and the table (name or ARN). Vercel signs in to AWS with OIDC, so there are no AWS keys to store.
//
// Each stored object is one item keyed by its path (e.g. "articles/<slug>.json"). JSON records keep their text in `body`.
// Files (images) can be up to 4 MB but a DynamoDB item is capped at 400 KB, so a file is split into 350 KB pieces stored
// under "_chunks/<path>/<n>", with the file's own item holding the piece count and content type.
import { DescribeTableCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { awsCredentialsProvider } from "@vercel/functions/oidc";

const CHUNK = 350 * 1024;
const PARTITION = "site"; // used only when the table has a sort key: every item shares this partition

// Finds the table from the integration's environment variables (Vercel prefixes them, e.g. AWS_STORAGE_DYNAMODB_TABLE_NAME,
// AWS_STORAGE_AWS_ROLE_ARN). Returns null when DynamoDB isn't connected.
export function dynamoConfig(env = process.env) {
  const pick = (re) => Object.entries(env).find(([k, v]) => re.test(k) && v)?.[1];
  const table = pick(/(^|_)DYNAMODB_TABLE_NAME$/);
  const region = pick(/(^|_)AWS_REGION$/);
  const roleArn = pick(/(^|_)AWS_ROLE_ARN$/);
  if (!table || !region || !roleArn) return null;
  return { table, region, roleArn, hashKey: pick(/(^|_)DYNAMODB_TABLE_PARTITION_KEY$/) || null, rangeKey: pick(/(^|_)DYNAMODB_TABLE_SORT_KEY$/) || null };
}

// clients: optional { raw, doc } for tests. Otherwise the AWS SDK signs in through Vercel's OIDC token.
export function dynamoStore(cfg, { SITE, clients } = {}) {
  const raw = clients?.raw || new DynamoDBClient({ region: cfg.region, credentials: awsCredentialsProvider({ roleArn: cfg.roleArn }) });
  const doc = clients?.doc || DynamoDBDocumentClient.from(raw);
  // The table's key names: read once from the table itself (the integration picks them).
  let keys;
  async function keyNames() {
    if (keys) return keys;
    if (cfg.hashKey) return (keys = { hash: cfg.hashKey, range: cfg.rangeKey });
    const t = (await raw.send(new DescribeTableCommand({ TableName: cfg.table }))).Table;
    const hash = t.KeySchema.find((k) => k.KeyType === "HASH").AttributeName;
    const range = t.KeySchema.find((k) => k.KeyType === "RANGE")?.AttributeName || null;
    return (keys = { hash, range });
  }
  const keyFor = async (path) => { const k = await keyNames(); return k.range ? { [k.hash]: PARTITION, [k.range]: path } : { [k.hash]: path }; };
  const pathOf = (item, k) => (k.range ? item[k.range] : item[k.hash]);

  async function getItem(path) {
    return (await doc.send(new GetCommand({ TableName: cfg.table, Key: await keyFor(path), ConsistentRead: true }))).Item || null;
  }
  async function putItem(path, fields) {
    await doc.send(new PutCommand({ TableName: cfg.table, Item: { ...(await keyFor(path)), ...fields } }));
  }
  async function deleteItem(path) {
    await doc.send(new DeleteCommand({ TableName: cfg.table, Key: await keyFor(path) }));
  }

  const store = {
    backend: "dynamodb",
    table: cfg.table,
    // Same shape as Blob's list: [{ pathname, uploadedAt, size }], every page, no bodies.
    async list(prefix = "") {
      const k = await keyNames(), out = [];
      const names = { "#p": k.range || k.hash, "#u": "uploadedAt", "#s": "size" };
      let start;
      do {
        let page;
        if (k.range) {
          names["#h"] = k.hash;
          page = await doc.send(new QueryCommand({
            TableName: cfg.table, ExclusiveStartKey: start, ConsistentRead: true, ProjectionExpression: "#p, #u, #s",
            KeyConditionExpression: prefix ? "#h = :h AND begins_with(#p, :p)" : "#h = :h",
            ExpressionAttributeNames: names, ExpressionAttributeValues: { ":h": PARTITION, ...(prefix ? { ":p": prefix } : {}) },
          }));
        } else {
          page = await doc.send(new ScanCommand({
            TableName: cfg.table, ExclusiveStartKey: start, ConsistentRead: true, ProjectionExpression: "#p, #u, #s",
            ...(prefix ? { FilterExpression: "begins_with(#p, :p)", ExpressionAttributeValues: { ":p": prefix } } : {}),
            ExpressionAttributeNames: names,
          }));
        }
        for (const it of page.Items || []) {
          const pathname = pathOf(it, k);
          if (!pathname.startsWith("_chunks/")) out.push({ pathname, uploadedAt: it.uploadedAt, size: it.size || 0 });
        }
        start = page.LastEvaluatedKey;
      } while (start);
      return out.sort((a, b) => a.pathname.localeCompare(b.pathname));
    },
    async writeRecord(pathname, obj, uploadedAt = new Date().toISOString()) {
      const body = JSON.stringify(obj);
      await putItem(pathname, { kind: "json", body, uploadedAt, size: Buffer.byteLength(body) });
    },
    // JSON saved with writeFile (published and edited articles) is stored as a file: read it back the same way.
    async readRecord(pathname) {
      const it = await getItem(pathname);
      if (!it) return null;
      if (it.kind === "json") return JSON.parse(it.body);
      if (it.kind === "file" && /json/i.test(it.contentType || "")) {
        const f = await store.readBinary(pathname);
        return f ? JSON.parse(f.buf.toString("utf8")) : null;
      }
      return null;
    },
    async readFile(blob) { return store.readRecord(blob.pathname); },
    async writeFile(pathname, buf, contentType, overwrite = false, uploadedAt = new Date().toISOString()) {
      if (!overwrite && (await getItem(pathname))) throw new Error(`Already exists: ${pathname}`);
      const n = Math.max(1, Math.ceil(buf.length / CHUNK));
      for (let i = 0; i < n; i++) await putItem(`_chunks/${pathname}/${i}`, { kind: "chunk", data: buf.subarray(i * CHUNK, (i + 1) * CHUNK), uploadedAt });
      await putItem(pathname, { kind: "file", chunks: n, contentType, uploadedAt, size: buf.length });
      return `${SITE}/media/${pathname}`;
    },
    // Returns { buf, contentType } or null.
    async readBinary(pathname) {
      const it = await getItem(pathname);
      if (!it || it.kind !== "file") return null;
      const parts = [];
      for (let i = 0; i < it.chunks; i++) {
        const c = await getItem(`_chunks/${pathname}/${i}`);
        if (!c) return null;
        parts.push(Buffer.from(c.data));
      }
      return { buf: Buffer.concat(parts), contentType: it.contentType };
    },
    async stat(pathname) {
      const it = await getItem(pathname);
      return it ? { pathname, uploadedAt: it.uploadedAt, size: it.size || 0, kind: it.kind } : null;
    },
    async remove(pathname) {
      const it = await getItem(pathname);
      if (!it) return;
      if (it.kind === "file") for (let i = 0; i < it.chunks; i++) await deleteItem(`_chunks/${pathname}/${i}`);
      await deleteItem(pathname);
    },
  };
  return store;
}
