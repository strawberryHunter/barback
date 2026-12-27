/**
 * A PDF reader to check what BeadLens writes with, for the tests. Any Python with pypdf will do; set
 * BEADLENS_PYTHON to point at one. Where there is none the tests that need it are skipped by name, never
 * quietly passed.
 */
import { execFileSync } from "node:child_process";

export const PYTHON = process.env.BEADLENS_PYTHON ?? "python3";

let known: boolean | null = null;

/** Whether that Python can read a PDF. Asked once. */
export function canReadPdf(): boolean {
  if (known !== null) return known;
  try {
    execFileSync(PYTHON, ["-I", "-c", "import pypdf"], { stdio: "ignore" });
    known = true;
  } catch {
    // no reader here: the caller skips the test and says so, it does not pass it quietly
    known = false;
  }
  return known;
}

/** The text of every page, as the reader sees it. */
export function readPdf(file: string): { pages: number; text: string } {
  const code = "import sys; from pypdf import PdfReader; r=PdfReader(sys.argv[1]); print(len(r.pages)); print('\\n'.join(p.extract_text() for p in r.pages))";
  const out = execFileSync(PYTHON, ["-I", "-c", code, file], { encoding: "utf8" });
  const first = out.indexOf("\n");
  return { pages: Number(out.slice(0, first)), text: out.slice(first + 1) };
}
