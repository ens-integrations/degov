import assert from "node:assert/strict";
import test from "node:test";

import { encodeAbiParameters } from "viem";
import { mainnet } from "viem/chains";

import { resolveEnsRecord } from "../src/app/api/common/ens-cache.ts";

import type { Config } from "../src/types/config.ts";

const DEGOV_API = "https://degov-api.example";
const resolved = "0x2222222222222222222222222222222222222222";
const resolver = "0x3333333333333333333333333333333333333333";
const config = { code: "l2-dao", chain: { id: 46, rpcs: ["https://l2.example"] } } as Config;

function mockFetch(t: test.TestContext, rpcAvailable: boolean) {
  const env = { ...process.env };
  t.after(() => {
    process.env = env;
  });
  process.env = { ...env, NEXT_PUBLIC_DEGOV_API: DEGOV_API };
  delete process.env.DEGOV_ENS_RPC_URL;
  delete process.env.DEGOV_ENS_RPC_URLS;

  const requests: { url: string; to?: string }[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const body = JSON.parse(String(init?.body));
    if (url.startsWith(DEGOV_API)) {
      requests.push({ url });
      return Response.json({ data: { ens: { address: resolver, name: body.variables.name } } });
    }

    requests.push({ url, to: body.params[0].to });
    if (!rpcAvailable) return new Response("unavailable", { status: 400 });

    const address = encodeAbiParameters([{ type: "address" }], [resolved]);
    const result = encodeAbiParameters([{ type: "bytes" }, { type: "address" }], [address, resolver]);
    return Response.json({ jsonrpc: "2.0", id: body.id, result });
  });
  return requests;
}

test("ENS lookups use the mainnet Universal Resolver when no ENS RPC is configured", async (t) => {
  const requests = mockFetch(t, true);

  const record = await resolveEnsRecord(config, { name: "rpc.example.eth" });

  assert.equal(record.address, resolved);
  assert.deepEqual(
    requests.map(({ url, to }) => [new URL(url).origin, to?.toLowerCase()]),
    [[new URL(mainnet.rpcUrls.default.http[0]).origin, mainnet.contracts.ensUniversalResolver.address.toLowerCase()]]
  );
});

test("ENS lookups still fall back to the DeGov API when RPC resolution fails", async (t) => {
  const requests = mockFetch(t, false);

  const record = await resolveEnsRecord(config, { name: "api.example.eth" });

  assert.equal(record.address, resolver);
  assert.equal(requests.at(-1)?.url, `${DEGOV_API}/graphql`);
});
