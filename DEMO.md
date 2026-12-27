# Demo recording script (60–90 seconds, unedited)

Record the terminal only (no face, no voice needed). One take, no cuts.

1. (0:00) Show the repo README title + safety model briefly.
2. (0:10) Run the free quote check and let the 402 quote print:
   `npm run quote -- --dry-run`
3. (0:25) Show the wallet balance (proves a real funded Base wallet):
   `npx vapi-network balance`
4. (0:35) Run the live paid demo:
   `npm run demo`
   Wait for HTTP 200, the paid amount, the BaseScan settlement link,
   and the route summary.
5. (1:10) Open the settlement tx on BaseScan in the browser, show the
   0.001 USDC transfer on Base mainnet.
6. (1:20) End on the terminal line: "No swap was broadcast".

Total cost of recording: exactly 0.001 USDC from the local vapi wallet.
