import { parentPort } from "node:worker_threads";
import { rankByCosineSimilarity } from "./long-term-memory-vector-math.js";

if (!parentPort) throw new Error("Long-term-memory vector worker requires parentPort");

parentPort.on("message", (message) => {
    try {
        const results = rankByCosineSimilarity(message.query, message.candidates, message.limit);
        parentPort.postMessage({ ok: true, results });
    } catch (error) {
        parentPort.postMessage({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
        });
    }
});
