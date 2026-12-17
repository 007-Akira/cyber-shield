import "dotenv/config";
import { createServer } from "node:http";
import { createServer as viteServer } from "vite";
import api, { config } from "./http";
import { createStorage } from "./storage";
config();
createStorage();
const vite = await viteServer({ server: { middlewareMode: true } });
createServer((req, res) => {
  if (req.url?.startsWith("/api/")) void api(req, res);
  else vite.middlewares(req, res);
}).listen(3000, "0.0.0.0", () =>
  console.log("CyberShield: http://localhost:3000 (development mock storage)"),
);
