/**
 * Base Route Scout — a standalone Base AI agent.
 *
 * It scouts a cross-chain swap/bridge route for a human or another agent
 * BEFORE any wallet signs a swap. Route data comes from LI.FI through
 * vAPI Network's Call directory, paid per request over x402 in Base USDC
 * (0.001 USDC per call at the time of writing). No LI.FI account, no API
 * key, no subscription: the agent's local vapi-network wallet signs an
 * EIP-3009 USDC authorization for exactly the quoted amount, and LI.FI
 * settles it on Base mainnet.
 *
 * Safety model (the point of the agent):
 *  - It never broadcasts a swap. It returns the route, the fees, and the
 *    ready-to-sign transaction for a human to review.
 *  - `--dry-run` is free: it fetches the live HTTP 402 quote and stops,
 *    so you see the exact price, network, asset and payee first.
 *  - A live run refuses any quote above MAX_PRICE_USDC (default 0.001),
 *    and can pin the expected payee with EXPECTED_PAY_TO.
 *
 * Commands:
 *   npm run chains -- --dry-run     free live 402 quote for LI.FI chains
 *   npm run chains                  paid call (0.001 USDC), lists chains
 *   npm run quote -- --dry-run      free live 402 quote for a route quote
 *   npm run quote                   paid call, prints the best route
 *   npm run demo                    narrated end-to-end run for recording
 */

const VAPI_BASE = "https://api.vapinetwork.ai";
const LIFI = `${VAPI_BASE}/shim/lifi`;
const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

export interface X402Offer {
  scheme: string;
  network: string;
  amount: string; // atomic units (USDC has 6 decimals)
  asset: string;
  payTo: string;
  maxTimeoutSeconds?: number;
}

export function parseOffer(body: unknown): X402Offer {
  const accepts = (body as { accepts?: X402Offer[] })?.accepts;
  if (!Array.isArray(accepts) || accepts.length === 0) {
    throw new Error("402 response carried no accepts[] offer");
  }
  return accepts[0];
}

export function offerUsd(offer: X402Offer): number {
  return Number(offer.amount) / 1_000_000;
}

/** Refuse anything that is not the exact Base USDC deal we agreed to. */
export function assertOfferSafe(
  offer: X402Offer,
  maxPriceUsdc: number,
  expectedPayTo?: string,
): void {
  if (offer.scheme !== "exact") throw new Error(`unexpected scheme ${offer.scheme}`);
  if (offer.network !== "eip155:8453") throw new Error(`unexpected network ${offer.network}`);
  if (offer.asset.toLowerCase() !== BASE_USDC.toLowerCase()) {
    throw new Error(`unexpected asset ${offer.asset}`);
  }
  if (offerUsd(offer) > maxPriceUsdc) {
    throw new Error(`quote ${offerUsd(offer)} USDC exceeds cap ${maxPriceUsdc} USDC`);
  }
  if (expectedPayTo && offer.payTo.toLowerCase() !== expectedPayTo.toLowerCase()) {
    throw new Error(`quote pays ${offer.payTo}, expected ${expectedPayTo}`);
  }
}

/** Free: ask the endpoint its price. Returns the live 402 offer, pays nothing. */
export async function fetchQuote(endpoint: string, body: unknown): Promise<X402Offer> {
  const res = await fetch(`${LIFI}/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  if (res.status !== 402) {
    throw new Error(`expected HTTP 402 quote, got ${res.status}`);
  }
  return parseOffer(await res.json());
}

interface PayResult {
  status: number;
  body: unknown;
  payment?: {
    network?: string;
    amountUsd?: string;
    payTo?: string;
    settlement?: { transaction?: string; txHash?: string; hash?: string };
  };
}

/** Paid: sign the x402 authorization from the local vapi-network wallet. */
export async function payCall(
  endpoint: string,
  body: unknown,
  maxPriceUsdc: number,
  account: string,
  expectedPayTo?: string,
): Promise<PayResult> {
  // Dynamic import so --dry-run and tests work before `vapi setup` exists.
  const { createVapiClient } = await import("vapi-network");
  const vapi = await createVapiClient({ account });
  return (await vapi.call.pay({
    url: `${LIFI}/${endpoint}`,
    method: "POST",
    contentType: "application/json",
    body,
    maxPriceUsd: maxPriceUsdc,
    ...(expectedPayTo ? { expectedPayTo } : {}),
  })) as PayResult;
}

export function settlementTx(result: PayResult): string | undefined {
  const s = result.payment?.settlement;
  return s?.transaction ?? s?.txHash ?? s?.hash;
}

/** Turn a LI.FI quote response into a short human/agent readable verdict. */
export function summarizeQuote(body: unknown): string[] {
  const q = body as {
    tool?: string;
    estimate?: {
      fromAmount?: string;
      toAmount?: string;
      toAmountMin?: string;
      executionDuration?: number;
      feeCosts?: { amountUSD?: string; name?: string }[];
      gasCosts?: { amountUSD?: string }[];
    };
    action?: { fromChainId?: number; toChainId?: number };
    transactionRequest?: { to?: string; value?: string };
  };
  const est = q.estimate ?? {};
  const fees = (est.feeCosts ?? []).reduce((a, f) => a + Number(f.amountUSD ?? 0), 0);
  const gas = (est.gasCosts ?? []).reduce((a, g) => a + Number(g.amountUSD ?? 0), 0);
  const lines = [
    `route via: ${q.tool ?? "unknown tool"} (chain ${q.action?.fromChainId} -> ${q.action?.toChainId})`,
    `you send (atomic): ${est.fromAmount ?? "?"}`,
    `you receive (atomic): ${est.toAmount ?? "?"} (min ${est.toAmountMin ?? "?"})`,
    `fees: $${fees.toFixed(4)}  gas: $${gas.toFixed(4)}  est. time: ${est.executionDuration ?? "?"}s`,
  ];
  if (q.transactionRequest?.to) {
    lines.push(`ready-to-sign tx to: ${q.transactionRequest.to} (NOT broadcast — review first)`);
  }
  return lines;
}

const DEFAULT_QUOTE_BODY = {
  fromChain: "BAS", // Base
  toChain: "ARB", // Arbitrum
  fromToken: "USDC",
  toToken: "USDC",
  fromAmount: "1000000", // 1 USDC, atomic
  fromAddress: "0x04587A6432a546d792fC111099F26214A40471DE",
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function run(endpoint: string, body: unknown, dryRun: boolean): Promise<PayResult | null> {
  const max = Number(process.env.MAX_PRICE_USDC ?? arg("--max") ?? "0.001");
  const account = process.env.VAPI_ACCOUNT ?? arg("--account") ?? "main";
  const expectedPayTo = process.env.EXPECTED_PAY_TO;

  console.log(`[scout] asking LI.FI via vAPI Call for "${endpoint}" ...`);
  const offer = await fetchQuote(endpoint, body);
  assertOfferSafe(offer, max, expectedPayTo);
  console.log(
    `[scout] live x402 quote: ${offerUsd(offer)} USDC on Base (${offer.network}), payTo ${offer.payTo}`,
  );
  if (dryRun) {
    console.log("[scout] dry-run: quote verified, nothing signed, nothing paid.");
    return null;
  }
  console.log(`[scout] paying from local vapi wallet "${account}" (cap ${max} USDC) ...`);
  const result = await payCall(endpoint, body, max, account, expectedPayTo);
  console.log(`[scout] HTTP ${result.status}, paid ${result.payment?.amountUsd ?? offerUsd(offer)} USDC`);
  const tx = settlementTx(result);
  if (tx) console.log(`[scout] settlement tx: https://basescan.org/tx/${tx}`);
  return result;
}

async function main(): Promise<void> {
  const cmd = process.argv[2] ?? "demo";
  const dryRun = process.argv.includes("--dry-run");

  if (cmd === "chains") {
    const r = await run("chains", { chainTypes: ["EVM"] }, dryRun);
    if (r) {
      const chains = (r.body as { chains?: { key: string; name: string }[] })?.chains ?? [];
      console.log(`[scout] LI.FI supports ${chains.length} EVM chains, e.g. ` +
        chains.slice(0, 8).map((c) => `${c.key} ${c.name}`).join(", "));
    }
    return;
  }

  if (cmd === "quote") {
    const body = {
      ...DEFAULT_QUOTE_BODY,
      ...(arg("--from-chain") ? { fromChain: arg("--from-chain") } : {}),
      ...(arg("--to-chain") ? { toChain: arg("--to-chain") } : {}),
      ...(arg("--from-token") ? { fromToken: arg("--from-token") } : {}),
      ...(arg("--to-token") ? { toToken: arg("--to-token") } : {}),
      ...(arg("--amount") ? { fromAmount: arg("--amount") } : {}),
      ...(arg("--address") ? { fromAddress: arg("--address") } : {}),
    };
    const r = await run("quote", body, dryRun);
    if (r) for (const line of summarizeQuote(r.body)) console.log(`[scout] ${line}`);
    return;
  }

  if (cmd === "demo") {
    console.log("Base Route Scout — end-to-end demo");
    console.log("Goal: scout a 1 USDC Base -> Arbitrum route, paid via vAPI x402.");
    const r = await run("quote", DEFAULT_QUOTE_BODY, dryRun);
    if (r) {
      for (const line of summarizeQuote(r.body)) console.log(`[scout] ${line}`);
      console.log("[scout] done. No swap was broadcast; a human reviews the tx first.");
    }
    return;
  }

  console.error(`unknown command "${cmd}" (use chains | quote | demo)`);
  process.exitCode = 2;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(`[scout] failed: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  });
}
