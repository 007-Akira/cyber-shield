import { randomBytes, scryptSync } from "node:crypto";
import { writeFile, access, mkdir } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
try {
  await access(".env");
  console.error(
    ".env already exists. Edit it directly to preserve your settings.",
  );
  process.exit(1);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
let password = "";
if (process.stdin.isTTY) {
  process.stdout.write(
    "Choose a local moderator passphrase (12+ characters): ",
  );
  process.stdin.setRawMode(true);
  process.stdin.resume();
  password = await new Promise((resolve) => {
    let value = "";
    const key = (chunk) => {
      for (const char of chunk.toString()) {
        if (char === "\u0003") {
          process.stdin.setRawMode(false);
          process.exit(130);
        }
        if (char === "\r" || char === "\n") {
          process.stdin.off("data", key);
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    process.stdin.on("data", key);
  });
} else {
  const input = createInterface({ input: process.stdin });
  password = (await input[Symbol.asyncIterator]().next()).value || "";
  input.close();
}
if (password.length < 12) {
  console.error("Use a passphrase of at least 12 characters.");
  process.exit(1);
}
const salt = randomBytes(16),
  hash =
    "scrypt$32768$8$3$" +
    salt.toString("hex") +
    "$" +
    scryptSync(password, salt, 64, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 * 1024,
    }).toString("hex");
await mkdir(".local", { recursive: true });
await writeFile(
  ".env",
  `STORAGE_MODE=mock\nAPP_ORIGIN=http://localhost:3000\nCSRF_SECRET=${randomBytes(32).toString("hex")}\nADMIN_PASSWORD_HASH='${hash}'\nAI_API_URL=\n`,
  { flag: "wx", mode: 0o600 },
);
console.log(
  "Local .env created with a password hash and random CSRF secret. Start with npm run dev.",
);
