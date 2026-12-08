/**
 * Local JSON-RPC proxy for the demo recording environment.
 * The VM's headless Chromium cannot tunnel to the devnet RPC through the
 * egress proxy, but Node can. This server forwards RPC POSTs from the
 * browser (127.0.0.1) to Solana devnet. Recording-only; the public site
 * talks to devnet directly.
 */
import http from "http";

const PORT = 8899;
const UPSTREAM = process.env.RPC_UPSTREAM ?? "https://api.devnet.solana.com";

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", req.headers["access-control-request-headers"] ?? "*");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  if (req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ ok: true, upstream: UPSTREAM }));
  }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", async () => {
    try {
      const r = await fetch(UPSTREAM, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
      const text = await r.text();
      res.writeHead(r.status, { "content-type": "application/json" });
      res.end(text);
    } catch (e) {
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: String(e) }, id: null }));
    }
  });
});

server.listen(PORT, "127.0.0.1", () => console.log(`rpc proxy on http://127.0.0.1:${PORT} -> ${UPSTREAM}`));
