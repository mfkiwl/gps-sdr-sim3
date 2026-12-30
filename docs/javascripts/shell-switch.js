// Bash / Nushell switch for the shell code blocks.
//
// The pages contain only Bash. toNu() converts the subset of Bash that these
// docs use: line continuations, assignments, export, $VAR, $(...), for loops,
// ( subshells ), quoted heredocs and "> file". It throws on anything else.
// "make docs-check" compares both versions of every block in real shells.
(function () {
  "use strict";

  // Nushell has its own command with this name, so call the external one.
  const EXTERNAL = new Set(
    ("cal cp date du echo exec find kill ls mkdir mktemp mv open port ps pwd rm sort " +
      "split tee touch uname uniq watch which whoami").split(" "));
  const UNSUPPORTED = new Set(
    "if while until case function select source . eval set unset local trap test [ [[ {".split(" "));
  const NAME = /^[A-Za-z_][A-Za-z0-9_]*/;

  // ---------- Bash reader ----------

  function lex(src, start, nested) {
    const tokens = [];
    let i = start;
    let heredoc = null;

    const fail = (what) => {
      throw new Error("unsupported Bash: " + what);
    };
    function variable() {
      // src[i] is "$"
      if (src[i + 1] === "(") {
        const inner = lex(src, i + 2, true);
        i = inner.end;
        return { kind: "command", tokens: inner.tokens };
      }
      if (src[i + 1] === "?") {
        i += 2;
        return { kind: "status" };
      }
      const braces = src[i + 1] === "{";
      const name = NAME.exec(src.slice(i + (braces ? 2 : 1)));
      if (!name) fail("$ expansion");
      i += name[0].length + (braces ? 2 : 1);
      if (braces && src[i++] !== "}") fail("brace modifier");
      return { kind: "variable", name: name[0] };
    }
    function word() {
      const parts = [];
      while (i < src.length && !/[\s|&;()<>]/.test(src[i])) {
        const c = src[i];
        if (c === "'") {
          const end = src.indexOf("'", i + 1);
          if (end < 0) fail("open quote");
          parts.push({ kind: "single", text: src.slice(i + 1, end) });
          i = end + 1;
        } else if (c === '"') {
          i++;
          let text = "";
          const before = parts.length;
          while (src[i] !== '"') {
            if (i >= src.length) fail("open quote");
            if (src[i] === "$") {
              if (text) parts.push({ kind: "double", text });
              text = "";
              parts.push(variable());
            } else if (src[i] === "\\" || src[i] === String.fromCharCode(96)) {
              fail("escape in double quotes");
            } else {
              text += src[i++];
            }
          }
          i++;
          if (text || parts.length === before) parts.push({ kind: "double", text });
        } else if (c === "$") {
          parts.push(variable());
        } else if (c === "\\" || c === String.fromCharCode(96)) {
          if (src[i + 1] === "\n") break;
          fail("escape");
        } else {
          let text = "";
          while (i < src.length && !/[\s|&;()<>'"$\\\x60]/.test(src[i])) text += src[i++];
          parts.push({ kind: "bare", text });
        }
      }
      return { type: "word", parts };
    }

    while (i < src.length) {
      const rest = src.slice(i);
      let m;
      if ((m = /^\\\n[ \t]*/.exec(rest))) {
        tokens.push({ type: "continue", text: m[0].slice(1) });
        i += m[0].length;
      } else if (rest[0] === "\n") {
        i++;
        if (heredoc) {
          const end = src.indexOf("\n" + heredoc.tag, i - 1);
          if (end < 0) fail("open heredoc");
          heredoc.body = src.slice(i, end + 1);
          i = end + 1 + heredoc.tag.length;
          heredoc = null;
          if (src[i] === "\n") i++;
        }
        tokens.push({ type: "newline" });
      } else if ((m = /^[ \t]+/.exec(rest))) {
        tokens.push({ type: "space", text: m[0] });
        i += m[0].length;
      } else if (rest[0] === "#") {
        m = /^[^\n]*/.exec(rest);
        tokens.push({ type: "comment", text: m[0] });
        i += m[0].length;
      } else if ((m = /^<<'(\w+)'/.exec(rest))) {
        heredoc = { type: "heredoc", tag: m[1], body: "" };
        tokens.push(heredoc);
        i += m[0].length;
      } else if (rest[0] === ")" && nested) {
        return { tokens, end: i + 1 };
      } else if ((m = /^(\|\||&&|>>|<<|[|&;()<>])/.exec(rest))) {
        tokens.push({ type: "operator", text: m[0] });
        i += m[0].length;
      } else {
        tokens.push(word());
      }
    }
    if (nested) fail("open $(");
    return { tokens, end: i };
  }

  // ---------- Nushell writer ----------

  function quote(text) {
    if (!/["\\]/.test(text)) return '"' + text + '"';
    if (!text.includes("'")) return "'" + text + "'";
    return '"' + text.replace(/["\\]/g, "\\$&") + '"';
  }

  function writeWord(token, role, env) {
    const parts = token.parts;
    const caret = role === "command" ? "^" : "";
    const variable = (p) => (env.has(p.name) ? "$env." : "$") + p.name;
    if (parts.some((p) => p.kind === "status")) throw new Error("unsupported Bash: $?");

    if (parts.every((p) => "text" in p)) {
      const text = parts.map((p) => p.text).join("");
      if (parts.length === 1 && parts[0].kind === "single") return caret + "'" + text + "'";
      if (parts.length === 1 && parts[0].kind === "bare" && role !== "value") {
        if (/^[\w\-./:,=+@%*?~]+$/.test(text)) {
          return (role === "command" && EXTERNAL.has(text) ? "^" : "") + text;
        }
      }
      return caret + quote(text);
    }
    if (parts.length === 1) {
      const p = parts[0];
      return caret + (p.kind === "variable" ? variable(p) : "(" + write(p.tokens, env) + ")");
    }
    return caret + '$"' + parts.map((p) => {
      if (p.kind === "variable") return "(" + variable(p) + ")";
      if (p.kind === "command") return "(" + write(p.tokens, env) + ")";
      return p.text.replace(/["\\()]/g, "\\$&");
    }).join("") + '"';
  }

  const bareText = (t) =>
    t && t.type === "word" && t.parts.length === 1 && t.parts[0].kind === "bare"
      ? t.parts[0].text : null;

  function assignment(token) {
    const first = token && token.type === "word" && token.parts[0];
    const m = first && first.kind === "bare" && /^([A-Za-z_]\w*)=([\s\S]*)$/.exec(first.text);
    if (!m) return null;
    const parts = token.parts.slice(1);
    if (m[2] || !parts.length) parts.unshift({ kind: "bare", text: m[2] });
    return { name: m[1], value: { type: "word", parts } };
  }

  function writeStatement(tokens, env) {
    tokens = tokens.slice();
    let indent = "";
    let comment = "";
    if (tokens[0] && tokens[0].type === "space") indent = tokens.shift().text;
    if (tokens.length && tokens[tokens.length - 1].type === "comment") {
      comment = tokens.pop().text;
      if (tokens.length && tokens[tokens.length - 1].type === "space") {
        comment = tokens.pop().text + comment;
      }
    }
    while (tokens.length && tokens[tokens.length - 1].type === "space") tokens.pop();
    if (!tokens.length) return indent + comment;

    const solid = tokens.filter((t) => t.type !== "space");
    const first = bareText(solid[0]);
    const operator = (t, text) => t && t.type === "operator" && t.text === text;

    if (solid.length === 1 && operator(solid[0], "(")) return indent + "do {" + comment;
    if (solid.length === 1 && operator(solid[0], ")")) return indent + "}" + comment;
    if (solid.length === 1 && first === "done") return indent + "}" + comment;
    if (first === "for") {
      const end = solid.length;
      if (bareText(solid[2]) !== "in" || bareText(solid[end - 1]) !== "do" ||
          !operator(solid[end - 2], ";")) {
        throw new Error("unsupported Bash: for loop form");
      }
      const items = solid.slice(3, end - 2).map((t) => writeWord(t, "argument", env));
      return indent + "for " + bareText(solid[1]) + " in [" + items.join(" ") + "] {" + comment;
    }
    if (UNSUPPORTED.has(first)) throw new Error("unsupported Bash: " + first);

    const exported = first === "export";
    const target = assignment(solid[exported ? 1 : 0]);
    if (exported || target) {
      if (!target || solid.length !== (exported ? 2 : 1)) {
        throw new Error("unsupported Bash: assignment form");
      }
      const value = writeWord(target.value, "value", env);
      if (exported) env.add(target.name);
      else env.delete(target.name);
      return indent + (exported ? "$env." : "let ") + target.name + " = " + value + comment;
    }

    // Nushell already stops when a command fails, so "|| exit $?" is not needed.
    const tail = solid.slice(-3);
    if (operator(tail[0], "||") && bareText(tail[1]) === "exit") {
      tokens = tokens.slice(0, tokens.indexOf(tail[0]));
      while (tokens[tokens.length - 1].type === "space") tokens.pop();
    }

    let out = "";
    let role = "command";
    let input = "";
    let multiline = false;
    for (const t of tokens) {
      if (t.type === "space") {
        out += t.text;
      } else if (t.type === "continue") {
        out = out.replace(/[ \t]+$/, "") + t.text;
        multiline = true;
      } else if (t.type === "heredoc") {
        if (t.body.includes("'#")) throw new Error("unsupported Bash: '# in heredoc");
        input = "r#'" + t.body + "'# | ";
        out = out.replace(/[ \t]+$/, "");
      } else if (t.type === "operator") {
        if (t.text === ">" || t.text === ">>") out += "o" + t.text;
        else if (t.text === "|") {
          out += "|";
          role = "command";
        } else throw new Error("unsupported Bash: " + t.text);
      } else {
        out += writeWord(t, role, env);
        role = "argument";
      }
    }
    // Parentheses let one Nushell command span several lines.
    return indent + input + (multiline ? "(" + out + ")" : out) + comment;
  }

  function write(tokens, env) {
    const lines = [[]];
    for (const t of tokens) {
      if (t.type === "newline") lines.push([]);
      else lines[lines.length - 1].push(t);
    }
    return lines.map((line) => writeStatement(line, env)).join("\n");
  }

  const newEnv = () => new Set(["HOME", "PATH", "PWD", "USER"]);

  // env remembers exported names from earlier blocks on the same page.
  function toNu(bash, env) {
    if (/^\s*-/.test(bash)) return bash; // a list of options, not a command
    return write(lex(bash, 0, false).tokens, env || newEnv());
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { toNu, newEnv };
    return;
  }

  // ---------- Page ----------

  const KEY = "docs-shell";
  const SHELLS = [["bash", "Bash"], ["nu", "Nushell"]];
  let shell = "bash";
  try {
    if (localStorage.getItem(KEY) === "nu") shell = "nu";
  } catch (_) { /* storage is blocked */ }
  const updates = new Set();

  function select(next) {
    shell = next;
    try {
      localStorage.setItem(KEY, next);
    } catch (_) { /* storage is blocked */ }
    updates.forEach((update) => update());
  }

  // Calls update() now and after each change. Returns the switch element.
  function createSwitch(update) {
    const root = document.createElement("div");
    root.className = "shell-switch";
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", "Shell");
    const buttons = SHELLS.map(([id, label]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", () => {
        // Keep this block in place when blocks above it change height.
        const top = root.getBoundingClientRect().top;
        select(id);
        window.scrollBy({ top: root.getBoundingClientRect().top - top, behavior: "instant" });
      });
      root.append(button);
      return [id, button];
    });
    const run = () => {
      buttons.forEach(([id, button]) => button.setAttribute("aria-pressed", String(id === shell)));
      update(shell);
    };
    updates.add(run);
    run();
    return root;
  }

  const escapeHtml = (s) =>
    s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

  function highlightNu(code) {
    const token =
      /(r#'[\s\S]*?'#|\$?"(?:\\.|[^"\\])*"|'[^']*')|((?:^|(?<=\s))#[^\n]*)|((?:^|(?<=\n[ \t]*))(?:let|for|do)\b)|(\$[A-Za-z_][\w.]*)/g;
    let out = "";
    let last = 0;
    for (const m of code.matchAll(token)) {
      const css = m[1] ? "s2" : m[2] ? "c1" : m[3] ? "k" : "nv";
      out += escapeHtml(code.slice(last, m.index)) +
        '<span class="' + css + '">' + escapeHtml(m[0]) + "</span>";
      last = m.index + m[0].length;
    }
    return out + escapeHtml(code.slice(last));
  }

  function setup() {
    const env = newEnv();
    document.querySelectorAll(
      ".highlight.language-bash, .highlight.language-sh",
    ).forEach((block) => {
      const code = block.querySelector("pre > code");
      if (!code || block.querySelector(".shell-switch")) return;
      const bashHtml = code.innerHTML;
      let nuHtml;
      try {
        // The theme shows each direct child of <code> as a block, so use only one.
        nuHtml = "<span>" + highlightNu(toNu(code.textContent, env)) + "</span>";
      } catch (error) {
        console.warn("No Nushell version:", error.message);
        return;
      }
      block.prepend(createSwitch((current) => {
        code.innerHTML = current === "nu" ? nuHtml : bashHtml;
      }));
      block.classList.add("has-shell-switch");
    });
  }

  window.docsShell = {
    createSwitch,
    // Text for the selected shell. Falls back to Bash.
    text(bash) {
      try {
        return shell === "nu" ? toNu(bash) : bash;
      } catch (_) {
        return bash;
      }
    },
  };

  if (window.document$) {
    window.document$.subscribe(() => {
      updates.clear();
      setup();
    });
  } else if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setup);
  } else {
    setup();
  }
})();
