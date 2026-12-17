import { randomBytes, scryptSync } from "node:crypto";
let password = "";
for await (const chunk of process.stdin) password += chunk;
password = password.replace(/\r?\n$/, "");
if (password.length < 12) {
  console.error(
    "Use a passphrase of at least 12 characters, supplied through stdin.",
  );
  process.exit(1);
}
const salt = randomBytes(16);
console.log(
  "scrypt$32768$8$3$" +
    salt.toString("hex") +
    "$" +
    scryptSync(password, salt, 64, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 * 1024,
    }).toString("hex"),
);
