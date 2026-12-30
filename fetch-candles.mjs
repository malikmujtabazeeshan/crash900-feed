import fs from "node:fs/promises";

const symbol = process.env.SYMBOL || "CRASH900";
const appId = process.env.DERIV_APP_ID || "1089";
const outputFile = process.env.OUTPUT_FILE || "candles.json";
const granularity = Number(process.env.GRANULARITY || 60);
const count = Number(process.env.CANDLE_COUNT || 200);

const url = `wss://ws.derivws.com/websockets/v3?app_id=${encodeURIComponent(appId)}`;

let done = false;
let ws;

function finish(code, message) {
  if (done) return;
  done = true;
  if (message) {
    if (code === 0) console.log(message);
    else console.error(message);
  }
  try {
    ws?.close();
  } catch {
    // ignore close errors
  }
  process.exit(code);
}

const timer = setTimeout(() => {
  finish(1, `Timed out after 20s waiting for ${symbol} candles`);
}, 20000);

try {
  ws = new WebSocket(url);

  ws.addEventListener("open", () => {
    console.log(`Connected to Deriv WS. Requesting ${count} candles for ${symbol}...`);
    ws.send(
      JSON.stringify({
        ticks_history: symbol,
        adjust_start_time: 1,
        count,
        end: "latest",
        granularity,
        style: "candles",
      })
    );
  });

  ws.addEventListener("message", async (event) => {
    try {
      const data = JSON.parse(String(event.data));
      if (data.error) {
        clearTimeout(timer);
        finish(1, `Deriv API error: ${data.error.message}`);
        return;
      }
      if (Array.isArray(data.candles)) {
        clearTimeout(timer);
        const payload = {
          symbol,
          granularity,
          updatedAt: new Date().toISOString(),
          candles: data.candles,
        };
        await fs.writeFile(outputFile, JSON.stringify(payload, null, 2) + "\n", "utf8");
        finish(0, `Wrote ${data.candles.length} candles to ${outputFile}`);
      }
    } catch (err) {
      clearTimeout(timer);
      finish(1, `Failed to process response: ${err.message}`);
    }
  });

  ws.addEventListener("error", (err) => {
    clearTimeout(timer);
    finish(1, `WebSocket error: ${err?.message || "connection failed"}`);
  });

  ws.addEventListener("close", (event) => {
    if (!done) {
      clearTimeout(timer);
      finish(1, `WebSocket closed before candles arrived (code=${event.code})`);
    }
  });
} catch (err) {
  clearTimeout(timer);
  finish(1, `Startup error: ${err.message}`);
}
