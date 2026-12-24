const test = require("node:test");
const assert = require("node:assert/strict");
const createApp = require("./server");

const address = "0x" + "1".repeat(40);
const origin = "https://any-wallet.vercel.app";

async function setup(t, options = {}) {
  const app = createApp({ apiKey: "fixture", ...options });
  const server = app.listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  t.after(() => server.close());
  return (path = address, site = origin) => fetch(
    "http://127.0.0.1:" + server.address().port + "/transactions/" + path,
    { headers: { Origin: site } }
  );
}

test("approved UI receives only dashboard fields from Sepolia", async t => {
  const client = { get: async (_, options) => {
    assert.equal(options.params.chainid, 11155111);
    return { data: { status: "1", result: [{ from: address, input: "unused" }] } };
  }};
  const get = await setup(t, { client, limit: 1 });
  const response = await get();
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual((await response.json()).result, [{ from: address }]);
  assert.equal((await get()).status, 429);
});

test("origin, address and configuration checks precede API calls", async t => {
  const get = await setup(t, { apiKey: "" });
  assert.equal((await get(address, "https://example.org")).status, 403);
  assert.equal((await get("incomplete")).status, 400);
  assert.equal((await get(address, "http://127.0.0.1:5173")).status, 503);
});

test("upstream failures return a generic error and empty history is valid", async t => {
  let data = { status: "0", result: "provider detail" };
  const get = await setup(t, { client: { get: async () => ({ data }) } });
  const response = await get();
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "History unavailable" });
  data = { status: "0", message: "No transactions found", result: [] };
  assert.deepEqual((await (await get()).json()).result, []);
});
