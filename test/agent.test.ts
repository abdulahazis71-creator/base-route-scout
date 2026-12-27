import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOffer, offerUsd, assertOfferSafe, summarizeQuote, settlementTx } from "../src/agent.ts";

const LIVE_OFFER = {
  scheme: "exact",
  network: "eip155:8453",
  amount: "1000",
  asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  payTo: "0x29A57013BbF3fDBE2cCD6D3612FD45fd7ef27984",
};

test("parses a real vAPI 402 body shape", () => {
  const offer = parseOffer({ x402Version: 2, accepts: [LIVE_OFFER] });
  assert.equal(offerUsd(offer), 0.001);
});

test("accepts the live LI.FI offer under the default cap", () => {
  assertOfferSafe(LIVE_OFFER, 0.001, LIVE_OFFER.payTo);
});

test("refuses a quote above the cap", () => {
  assert.throws(() => assertOfferSafe({ ...LIVE_OFFER, amount: "5000" }, 0.001), /exceeds cap/);
});

test("refuses the wrong network, asset, scheme or payee", () => {
  assert.throws(() => assertOfferSafe({ ...LIVE_OFFER, network: "eip155:1" }, 0.001), /network/);
  assert.throws(() => assertOfferSafe({ ...LIVE_OFFER, asset: "0x0000000000000000000000000000000000000000" }, 0.001), /asset/);
  assert.throws(() => assertOfferSafe({ ...LIVE_OFFER, scheme: "upto" }, 0.001), /scheme/);
  assert.throws(() => assertOfferSafe(LIVE_OFFER, 0.001, "0x04587A6432a546d792fC111099F26214A40471DE"), /expected/);
});

test("summarizes a LI.FI quote without broadcasting anything", () => {
  const lines = summarizeQuote({
    tool: "across",
    action: { fromChainId: 8453, toChainId: 42161 },
    estimate: {
      fromAmount: "1000000", toAmount: "999000", toAmountMin: "990000",
      executionDuration: 12,
      feeCosts: [{ amountUSD: "0.001" }], gasCosts: [{ amountUSD: "0.002" }],
    },
    transactionRequest: { to: "0x1234567890abcdef1234567890abcdef12345678" },
  });
  assert.match(lines.join("\n"), /8453 -> 42161/);
  assert.match(lines.join("\n"), /NOT broadcast/);
});

test("finds the settlement tx hash in a pay result", () => {
  assert.equal(
    settlementTx({ status: 200, body: {}, payment: { settlement: { transaction: "0xabc" } } }),
    "0xabc",
  );
});
