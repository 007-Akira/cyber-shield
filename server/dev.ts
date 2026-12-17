import "dotenv/config";
import { createServer } from "node:http";
import { createServer as viteServer } from "vite";
import api, { config } from "./http";
import { createStorage } from "./storage";
config();
createStorage();
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("Invalid development PORT");
const vite = await viteServer({
  server: { middlewareMode: true, hmr: { port: port + 20000 } },
});
createServer((req, res) => {
  if (req.url?.startsWith("/api/")) void api(req, res);
  else vite.middlewares(req, res);
}).listen(port, "0.0.0.0", () =>
  console.log(
    `CyberShield: http://localhost:${port} (${process.env.STORAGE_MODE} storage)`,
  ),
);
