// TEST ONLY: serves a folder on 127.0.0.1 so a TEST Lite build can run its real update flow (N -> N+1) on this
// computer without publishing anything (docs/piteco-lite/RELATORIO-TESTES-LITE.md).
//
//   node scripts/lite/qa-update-server.mjs --dir <folder with latest.json and the installer> --port 8765 [--cut-at 0.5]
//
// --cut-at F drops the connection after sending that fraction of the installer: the interrupted-download test.
import { createReadStream, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import process from "node:process";

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const dir = path.resolve(arg("dir", "."));
const port = Number(arg("port", "8765"));
const cutAt = arg("cut-at", null) === null ? null : Number(arg("cut-at", "1"));

http
  .createServer((request, response) => {
    const name = decodeURIComponent((request.url ?? "/").split("?")[0]).replace(/^\/+/, "");
    const file = path.join(dir, name);
    if (!file.startsWith(dir) || name.includes("..")) {
      response.writeHead(403).end();
      return;
    }
    let size;
    try {
      size = statSync(file).size;
    } catch {
      response.writeHead(404).end();
      console.log(`404 ${name}`);
      return;
    }
    console.log(`200 ${name} (${size} bytes)${cutAt !== null && name.endsWith(".exe") ? ` corte em ${Math.round(cutAt * 100)}%` : ""}`);
    response.writeHead(200, { "content-length": size, "content-type": name.endsWith(".json") ? "application/json" : "application/octet-stream" });
    if (cutAt !== null && name.endsWith(".exe")) {
      const stream = createReadStream(file, { end: Math.floor(size * cutAt) });
      stream.on("end", () => request.socket.destroy());
      stream.pipe(response, { end: false });
      return;
    }
    createReadStream(file).pipe(response);
  })
  .listen(port, "127.0.0.1", () => console.log(`[qa-update-server] http://127.0.0.1:${port}/ -> ${dir}`));
