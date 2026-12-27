import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { crc32, zip } from "./zip";

describe("zip", () => {
  it("knows the CRC of a known string", () => {
    // the CRC-32 of "123456789" is 0xCBF43926, the standard check value
    expect(crc32(new TextEncoder().encode("123456789")).toString(16)).toBe("cbf43926");
  });

  it("writes a file that unzip reads back", () => {
    const bytes = zip([
      { name: "a.itp", text: "[ atoms ]\n1 TC5\n" },
      { name: "folder/b.ndx", text: "[ R1 ]\n1 2 3\n" },
    ]);
    const dir = mkdtempSync(join(tmpdir(), "beadlens-zip-"));
    writeFileSync(join(dir, "out.zip"), bytes);
    const list = execFileSync("unzip", ["-l", join(dir, "out.zip")], { encoding: "utf8" });
    expect(list).toContain("a.itp");
    expect(list).toContain("folder/b.ndx");
    const text = execFileSync("unzip", ["-p", join(dir, "out.zip"), "a.itp"], { encoding: "utf8" });
    expect(text).toBe("[ atoms ]\n1 TC5\n");
    // the same input gives the same bytes
    expect(Buffer.from(zip([{ name: "a.itp", text: "x" }])).equals(Buffer.from(zip([{ name: "a.itp", text: "x" }])))).toBe(true);
  });

  it("refuses to write an empty zip", () => {
    expect(() => zip([])).toThrow(/at least one file/);
  });

  it("holds bytes as they are and says when an entry has neither text nor bytes", () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0, 255, 128]);
    const out = zip([{ name: "a.pdf", bytes }]);
    const at = out.length - 22 - (46 + 5) - (30 + 5) - bytes.length;
    expect([...out.slice(at + 30 + 5, at + 30 + 5 + bytes.length)]).toEqual([...bytes]);
    expect(() => zip([{ name: "b.txt" }])).toThrow(/either text or bytes/);
    expect(() => zip([{ name: "b.txt", text: "x", bytes }])).toThrow(/either text or bytes/);
  });
});
