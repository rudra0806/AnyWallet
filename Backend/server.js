const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const axios = require("axios");
require("dotenv").config({ quiet: true });

const origins = new Set([
  "https://any-wallet.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  ...(process.env.EXTRA_FRONTEND_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean),
]);

function createApp({ apiKey = process.env.ETHERSCAN_API_KEY, client = axios, limit = 20 } = {}) {
  const app = express();
  if (process.env.RENDER === "true") app.set("trust proxy", 1);
  app.use(helmet());
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.vary("Origin");
    const origin = req.get("Origin");
    if (origin && !origins.has(origin)) return res.status(403).json({ error: "Origin unavailable" });
    next();
  });
  app.use(cors({ origin: [...origins], methods: ["GET", "HEAD"] }));
  app.get("/", (req, res) => res.send("AnyWallet Backend Running"));

  const limits = {
    windowMs: 60000, standardHeaders: "draft-8", legacyHeaders: false,
    message: { error: "Too many requests. Please retry later." },
  };
  app.use("/transactions", rateLimit({ ...limits, limit }));
  const shared = rateLimit({ ...limits, limit: 90, keyGenerator: () => "sepolia" });
  app.get("/transactions/:address", (req, res, next) => {
    if (!/^0x[a-f0-9]{40}$/i.test(req.params.address)) {
      return res.status(400).json({ error: "Invalid address" });
    }
    if (!apiKey) return res.status(503).json({ error: "History unavailable" });
    next();
  }, shared, async (req, res) => {
    try {
      const { data } = await client.get("https://api.etherscan.io/v2/api", {
        timeout: 10000, maxRedirects: 0, maxContentLength: 4 * 1024 * 1024,
        params: {
          chainid: 11155111, module: "account", action: "txlist",
          address: req.params.address, startblock: 0, endblock: 99999999,
          sort: "desc", apikey: apiKey, offset: 100, page: 1,
        },
      });
      const empty = data.message === "No transactions found" && data.result?.length === 0;
      if (!Array.isArray(data.result) || (data.status !== "1" && !empty)) {
        return res.status(502).json({ error: "History unavailable" });
      }
      const result = data.result.slice(0, 100).map(
        ({ hash, from, to, value, timeStamp, blockNumber, isError }) =>
          ({ hash, from, to, value, timeStamp, blockNumber, isError })
      );
      res.json({ status: "1", message: "OK", result });
    } catch {
      res.status(502).json({ error: "History unavailable" });
    }
  });
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(err.status === 400 ? 400 : 500).json({ error: "Request failed" });
  });
  return app;
}

if (require.main === module) createApp().listen(process.env.PORT || 5000);
module.exports = createApp;
