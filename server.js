import http from "node:http";
import WebSocket from "ws";

const PORT = process.env.PORT || 3000;
const SYMBOL = process.env.SYMBOL || "CRASH900";
const APP_ID = process.env.DERIV_APP_ID || "1089";

let cachedCandles = [];
let lastUpdated = 0;

function fetchCandles() {
  return new Promise((resolve) => {
    const ws = new WebSocket(`wss://ws.derivws.com/websockets/v3?app_id=${APP_ID}`);
    const timer = setTimeout(() => {
      ws.terminate();
      resolve();
    }, 10000);

    ws.on("open", () => {
      ws.send(JSON.stringify({
        ticks_history: SYMBOL,
        adjust_start_time: 1,
        count: 800,
        end: "latest",
        granularity: 60,
        style: "candles"
      }));
    });

    ws.on("message", (raw) => {
      try {
        const data = JSON.parse(raw.toString());
        if (data.candles) {
          cachedCandles = data.candles.map((c) => ({
            time: c.epoch,
            high: Number(c.high),
            low: Number(c.low),
            close: Number(c.close)
          }));
          lastUpdated = Date.now();
        }
      } finally {
        clearTimeout(timer);
        ws.close();
        resolve();
      }
    });

    ws.on("error", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function refreshLoop() {
  await fetchCandles();
  setInterval(fetchCandles, 60000);
}

refreshLoop();

http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, count: cachedCandles.length, lastUpdated }));
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ candles: cachedCandles, lastUpdated }));
}).listen(PORT, () => {
  console.log(`Listening on ${PORT}`);
});
