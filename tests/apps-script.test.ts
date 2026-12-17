import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildSync } from "esbuild";
function harness() {
  const secret = "signing-secret-for-tests-".repeat(3);
  let values: Record<string, unknown[][]> = {};
  let locked = false,
    batches = 0,
    failBatch = false;
  const engine = buildSync({
    entryPoints: ["server/domain.ts"],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "ArenaEngine",
    platform: "neutral",
    target: "es2020",
  }).outputFiles[0].text;
  const context = createContext({
    console,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key: string) =>
          key === "SPREADSHEET_ID" ? "private-sheet" : secret,
      }),
    },
    Utilities: {
      Charset: { UTF_8: "utf8" },
      computeHmacSha256Signature: (data: string, key: string) => [
        ...createHmac("sha256", key).update(data).digest(),
      ],
    },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: (text: string) => ({
        setMimeType: () => JSON.parse(text),
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {
          locked = true;
        },
        hasLock: () => locked,
        releaseLock: () => {
          locked = false;
        },
      }),
    },
    Sheets: {
      Spreadsheets: {
        get: () => ({
          sheets: Object.keys(values).map((title, i) => ({
            properties: {
              title,
              sheetId: i,
              gridProperties: { rowCount: 1000, columnCount: 26 },
            },
          })),
        }),
        Values: {
          batchGet: () => ({
            valueRanges: Object.values(values).map((rows) => ({
              values: rows,
            })),
          }),
        },
        batchUpdate: ({
          requests,
        }: {
          requests: {
            updateCells?: {
              range: { sheetId: number };
              rows: {
                values: {
                  userEnteredValue: {
                    numberValue?: number;
                    stringValue?: string;
                  };
                }[];
              }[];
            };
          }[];
        }) => {
          expect(locked).toBe(true);
          if (failBatch) throw new Error("Simulated atomic batch failure");
          const draft = structuredClone(values),
            names = Object.keys(draft);
          for (const request of requests) {
            const update = request.updateCells;
            if (update)
              draft[names[update.range.sheetId]] = update.rows.map((row) =>
                row.values.map(
                  (cell) =>
                    cell.userEnteredValue.numberValue ??
                    cell.userEnteredValue.stringValue,
                ),
              );
          }
          values = draft;
          batches++;
        },
      },
    },
  });
  runInContext(engine, context);
  runInContext(readFileSync("google-apps-script/Code.gs", "utf8"), context);
  const schema = runInContext("SCHEMA", context) as Record<string, string[]>;
  values = Object.fromEntries(
    Object.entries(schema).map(([key, columns]) => [key, [[...columns]]]),
  );
  let nonce = 0;
  const envelope = (command: object) => {
    const payload = JSON.stringify(command),
      timestamp = Date.now().toString(),
      n = (++nonce).toString(16).padStart(48, "0");
    return {
      payload,
      timestamp,
      nonce: n,
      signature: createHmac("sha256", secret)
        .update(timestamp + "\n" + n + "\n" + payload)
        .digest("hex"),
    };
  };
  const post = (value: object) => {
    context.envelope = value;
    return runInContext(
      "doPost({postData:{contents:JSON.stringify(envelope)}})",
      context,
    );
  };
  return {
    post,
    envelope,
    snapshot: () => structuredClone(values),
    batches: () => batches,
    fail: () => {
      failBatch = true;
    },
    unlock: () => locked,
  };
}
describe("Apps Script signed and atomic storage protocol", () => {
  it("rejects invalid signatures, persists literal formula text and prevents replay", () => {
    const h = harness();
    const bad = h.envelope({ action: "join", token_hash: "p", ip: "one" });
    expect(h.post({ ...bad, signature: "invalid" })).toMatchObject({
      error: { code: "SIGNATURE" },
    });
    expect(h.batches()).toBe(0);
    const join = h.envelope({ action: "join", token_hash: "p", ip: "one" });
    expect(h.post(join)).toMatchObject({
      data: { pseudonym: "test-user-001" },
    });
    expect(h.post(join)).toMatchObject({ error: { code: "REPLAY" } });
    h.post(
      h.envelope({
        action: "send",
        token: "p",
        text: '=HYPERLINK("malicious") മലയാളം',
      }),
    );
    expect(h.snapshot().Messages[1][2]).toBe('=HYPERLINK("malicious") മലയാളം');
    expect(h.unlock()).toBe(false);
  });
  it("commits dataset and XP together and leaves both unchanged on batch failure", () => {
    const h = harness();
    for (const c of [
      { action: "join", token_hash: "p", ip: "one" },
      { action: "send", token: "p", text: "Fictional research sample" },
      { action: "adminSession", token_hash: "a" },
    ])
      h.post(h.envelope(c));
    const before = h.snapshot();
    h.fail();
    expect(
      h.post(
        h.envelope({
          action: "moderate",
          adminToken: "a",
          message_id: "m-1",
          revision: 0,
          label: "Offensive_Untargetede",
          decision: "approve",
          hash: "normalized-hash",
        }),
      ),
    ).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });
    expect(h.snapshot()).toEqual(before);
    expect(h.unlock()).toBe(false);
  });
});
