import { createServer } from "node:http";
import { handleApiRequest } from "./api.js";

const port = Number(process.env.API_PORT ?? 4174);
const maxBodySize = 16 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readBody(request) {
  if (request.method === "GET" || request.method === "HEAD") return undefined;

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodySize) throw new HttpError(413, "İstek gövdesi çok büyük.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function sendJson(response, status, value) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

const server = createServer((incoming, outgoing) => {
  void (async () => {
    try {
      const url = new URL(incoming.url ?? "/", `http://${incoming.headers.host ?? "127.0.0.1"}`);
      const headers = new Headers();
      const contentType = incoming.headers["content-type"];
      if (typeof contentType === "string") headers.set("content-type", contentType);
      const cookie = incoming.headers.cookie;
      if (typeof cookie === "string") headers.set("cookie", cookie);
      const authorization = incoming.headers.authorization;
      if (typeof authorization === "string") headers.set("authorization", authorization);
      const body = await readBody(incoming);
      const request = new Request(url, {
        method: incoming.method,
        headers,
        ...(body ? { body } : {}),
      });
      const response = await handleApiRequest(request);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(outgoing, error.status, { error: error.message });
        return;
      }
      console.error("API isteği işlenemedi:", error);
      if (!outgoing.headersSent) sendJson(outgoing, 500, { error: "Sunucu hatası oluştu." });
      else outgoing.destroy();
    }
  })();
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Ev Defteri API http://127.0.0.1:${port}`);
});

function closeServer() {
  server.close(() => process.exit(0));
}

process.on("SIGINT", closeServer);
process.on("SIGTERM", closeServer);
