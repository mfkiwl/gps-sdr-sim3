// Checks that the Bash and Nushell versions of every shell block in docs/ run the
// same commands. Every program is replaced by a stub that only logs its
// arguments, so nothing real runs. Usage: node tests/check_docs_shells.mjs [-v]
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const { toNu, newEnv } = createRequire(import.meta.url)(
  path.join(root, "docs/javascripts/shell-switch.js"));
const verbose = process.argv.includes("-v");
const which = (name) => execFileSync("/usr/bin/which", [name], { encoding: "utf8" }).trim();
const nu = which("nu");
const python = fs.realpathSync(which("python3"));

const STUB = [
  "#!" + python,
  "import json, os, sys",
  "name, args = os.path.basename(sys.argv[0]), sys.argv[1:]",
  "text = sys.stdin.read() if args[:1] == ['-'] else None",
  "with open(os.environ['STUB_LOG'], 'a') as log:",
  "    log.write(json.dumps([name, args, text, os.getcwd()]) + '\\n')",
  "if name == 'mkdir':",
  "    [os.makedirs(a, exist_ok=True) for a in args if a[:1] != '-']",
  "if name in ('date', 'mktemp', 'uv'): print('output-of-' + name)",
  "",
].join("\n");

function markdownBlocks(file) {
  const blocks = [];
  const lines = fs.readFileSync(file, "utf8").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const open = /^(\s*)(\x60{3,})\s*(\S*)/.exec(lines[i]);
    if (!open) continue;
    let end = i + 1;
    while (end < lines.length && lines[end].trim() !== open[2]) end++;
    if (open[3] === "bash" || open[3] === "sh") {
      const code = lines.slice(i + 1, end).map((l) => l.slice(open[1].length)).join("\n");
      blocks.push({ line: i + 1, code });
    }
    i = end;
  }
  return blocks;
}

function guideBlocks(file) {
  const html = fs.readFileSync(file, "utf8");
  return [...html.matchAll(/<pre id="step\dCode">([\s\S]*?)<\/pre>/g)].map((m) => ({
    line: html.slice(0, m.index).split("\n").length,
    code: m[1].replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&"),
  }));
}

function run(shellArgs, script) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "docs-shells-")));
  try {
    const bin = path.join(dir, "bin");
    const work = path.join(dir, "work");
    fs.mkdirSync(bin);
    fs.mkdirSync(work);
    const stub = (file) => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (!fs.existsSync(file)) fs.writeFileSync(file, STUB, { mode: 0o755 });
    };
    // Any word could be a program name. Extra stubs do no harm.
    for (const [word] of script.matchAll(/[\w./-]+/g)) {
      if (/^[A-Za-z][\w-]*$/.test(word) && word !== "pwd") stub(path.join(bin, word));
      if (/^(\.\/|processing\/\.venv)/.test(word) && !word.endsWith("/")) stub(path.join(work, word));
    }
    stub(path.join(work, "gps-sdr-sim")); // called as "$REPO/gps-sdr-sim"
    fs.symlinkSync("/bin/pwd", path.join(bin, "pwd"));
    const log = path.join(dir, "log");
    fs.writeFileSync(log, "");
    const result = spawnSync(shellArgs[0], [...shellArgs.slice(1), script], {
      cwd: work,
      encoding: "utf8",
      env: { PATH: bin, HOME: dir, PWD: work, STUB_LOG: log },
      timeout: 60000,
    });
    const clean = (s) => s.replaceAll(dir, "TMP");
    return {
      ok: result.status === 0,
      stderr: clean(result.stderr || String(result.error || "")),
      log: clean(fs.readFileSync(log, "utf8")).split("\n").filter(Boolean),
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Absolute programs would bypass the stubs, so point them into the work folder.
const contain = (code) =>
  code.replace(/(^|[\s=])\/(usr\/bin|opt\/homebrew|absolute\/path\/to\/gnss-sdr)/gm, "$1./abs/$2");

const files = fs.readdirSync(path.join(root, "docs"), { recursive: true })
  .filter((f) => f.endsWith(".md") || f === "x300tx/guide.html").sort();
let blocks = 0;
let commands = 0;
let failures = 0;
for (const file of files) {
  const full = path.join(root, "docs", file);
  const found = file.endsWith(".md") ? markdownBlocks(full) : guideBlocks(full);
  if (!found.length) continue;
  const env = newEnv();
  const bash = [];
  const nushell = [];
  for (const block of found) {
    blocks++;
    try {
      const code = contain(block.code);
      const converted = toNu(code, env);
      if (verbose) console.log("## " + file + ":" + block.line + "\n" + converted + "\n");
      if (/^\s*-/.test(code)) continue;
      bash.push(code);
      nushell.push(converted);
    } catch (error) {
      failures++;
      console.error("FAIL docs/" + file + ":" + block.line + ": " + error.message);
    }
  }
  if (!bash.length) continue;
  const a = run(["/bin/bash", "-e", "-c"], bash.join("\n"));
  const b = run([nu, "--no-config-file", "-c"], nushell.join("\n"));
  commands += a.log.length;
  const differs = a.log.findIndex((line, i) => line !== b.log[i]);
  if (!a.ok || !b.ok || differs >= 0 || a.log.length !== b.log.length) {
    failures++;
    console.error("FAIL docs/" + file + ": the shells ran different commands");
    if (differs >= 0) console.error("  bash: " + a.log[differs] + "\n  nu:   " + b.log[differs]);
    if (!a.ok) console.error("  bash: " + a.stderr);
    if (!b.ok) console.error("  nu: " + b.stderr);
  }
}
console.log(blocks + " blocks, " + commands + " commands compared, " + failures + " failures");
process.exit(failures ? 1 : 0);
