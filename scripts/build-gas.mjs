import { build } from "esbuild";
await build({
  entryPoints: ["server/domain.ts"],
  bundle: true,
  format: "iife",
  globalName: "ArenaEngine",
  platform: "neutral",
  target: "es2020",
  outfile: "google-apps-script/Engine.gs",
});
