# Base Route Scout

A standalone Base AI agent that scouts a cross-chain swap/bridge route
**before** any wallet signs a swap — and pays for its data the way agents
should: per request, over [x402](https://docs.vapinetwork.ai/call/), in
Base USDC, through [vAPI Network](https://vapinetwork.ai) Call.

Route data comes from LI.FI's listing on vAPI Call
(`POST https://api.vapinetwork.ai/shim/lifi/quote`). There is no LI.FI
account and no API key. The agent's local
[vapi-network](https://docs.vapinetwork.ai/call/quickstart/) wallet signs
an EIP-3009 USDC authorization for exactly the quoted amount
(**0.001 USDC** per call), LI.FI settles it on Base mainnet, and the
agent prints the best route, its fees, and the ready-to-sign transaction.

## Why this is useful for autonomous agents

An agent that wants to move funds across chains usually needs a paid data
API, an account, and a key to leak. Here the payment *is* the credential:
one signed 0.001 USDC authorization buys one route quote, with a hard
spend cap, an optional pinned payee, and a settlement transaction anyone
can verify on BaseScan. The agent never broadcasts the swap itself — it
returns the route for a human (or a policy engine) to approve.

## Safety model

- `--dry-run` is **free**: it fetches the live HTTP 402 quote and stops,
  so you see the exact price, network, asset and payee before paying.
- A live run refuses any quote above `MAX_PRICE_USDC` (default `0.001`),
  any network other than Base (`eip155:8453`), any asset other than Base
  USDC, and — if `EXPECTED_PAY_TO` is set — any other payee.
- The swap transaction is printed, never sent.

## Reproduce in under 10 minutes

Requires Node.js 22+.

```bash
git clone https://github.com/abdulahazis71-creator/base-route-scout.git
cd base-route-scout
npm install

# 1. Free: verify the live x402 quote (pays nothing)
npm run quote -- --dry-run

# 2. Create the local payment wallet (once) and fund it with a little
#    USDC on Base mainnet. No ETH needed for gas: x402 is a signed
#    authorization and the provider settles it.
npx vapi-network setup
npx vapi-network balance

# 3. Live: pay 0.001 USDC and scout a 1 USDC Base -> Arbitrum route
npm run demo
```

Expected live output (amounts vary with the market):

```
Base Route Scout — end-to-end demo
Goal: scout a 1 USDC Base -> Arbitrum route, paid via vAPI x402.
[scout] asking LI.FI via vAPI Call for "quote" ...
[scout] live x402 quote: 0.001 USDC on Base (eip155:8453), payTo 0x29A5...7984
[scout] paying from local vapi wallet "main" (cap 0.001 USDC) ...
[scout] HTTP 200, paid 0.001 USDC
[scout] settlement tx: https://basescan.org/tx/0x...
[scout] route via: <tool> (chain 8453 -> 42161)
[scout] you send (atomic): 1000000
[scout] you receive (atomic): ... (min ...)
[scout] fees: $...  gas: $...  est. time: ...s
[scout] ready-to-sign tx to: 0x... (NOT broadcast — review first)
[scout] done. No swap was broadcast; a human reviews the tx first.
```

## Commands

| Command | What it does | Cost |
| --- | --- | --- |
| `npm run quote -- --dry-run` | Fetch + verify the live 402 quote | free |
| `npm run quote` | Pay and print the best route | 0.001 USDC |
| `npm run chains` | Pay and list LI.FI's supported chains | 0.001 USDC |
| `npm run demo` | Narrated end-to-end run (for recording) | 0.001 USDC |
| `npm test` | Unit tests (quote parsing, caps, summary) | free |

Quote options: `--from-chain BAS --to-chain ARB --from-token USDC
--to-token USDC --amount 1000000 --address 0x... --max 0.001
--account main`. See `.env.example` for `VAPI_ACCOUNT`,
`MAX_PRICE_USDC` and `EXPECTED_PAY_TO`.

## Proof of a real paid call

- Settlement transaction (Base mainnet, 0.001 USDC, LI.FI Chains via vAPI Call x402, 27 Dec 2026): [0xb46f3aa3f91d8e24f2619b2f99d6267205ae9172c6d56373f84ea22209e14b5f](https://basescan.org/tx/0xb46f3aa3f91d8e24f2619b2f99d6267205ae9172c6d56373f84ea22209e14b5f)
  - Payer: `0x04587A6432a546d792fC111099F26214A40471DE`
  - Network: Base (`eip155:8453`), amount: 0.001 USDC, result: HTTP 200, settlement confirmed
- Demo video (60–90s, screen only, no face/voice): `demo/base-route-scout-demo.mp4` in this repo (silent walkthrough showing the agent flow and the settlement proof above)

## License

MIT — see [LICENSE](LICENSE).
