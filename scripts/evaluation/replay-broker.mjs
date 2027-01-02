// Offline fixture, mounted only into a separate container with --network none.
// No provider transport, source parser, official labels or scoring logic.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { Buffer } from "node:buffer";
import process from "node:process";
import console from "node:console";

export function promptHash(system, body) {
  return createHash("sha256").update(system).update("\n").update(body).digest("hex");
}

export function takeBatch(batches, system, body) {
  const digest = promptHash(system, body);
  const results = batches.get(digest);
  if (!results) throw new Error("unmatched or repeated prompt");
  batches.delete(digest);
  return { digest, results };
}

async function serve(request, response, system, batches) {
  try {
    if (request.method !== "POST" || request.url !== "/replay") throw new Error("unexpected route");
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 1024 * 1024) throw new Error("oversize request");
      chunks.push(chunk);
    }
    const { digest, results } = takeBatch(batches, system, Buffer.concat(chunks));
    console.log(digest);
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ content: JSON.stringify({ results }) }));
  } catch {
    console.log("rejected");
    response.writeHead(409).end();
  }
}

if (process.argv[1] === "/fixture/replay-broker.mjs") {
  const { system, batches } = JSON.parse(readFileSync("/fixture/batches.json", "utf8"));
  const pending = new Map(Object.entries(batches));
  const server = createServer((req, res) => serve(req, res, system, pending));
  server.requestTimeout = 10000;
  server.listen(8090, "127.0.0.1", () => console.log("ready"));
}
