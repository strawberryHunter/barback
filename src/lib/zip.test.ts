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
});
