package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// ravenryd guard: the checker's PreToolUse hook (docs/CHECKER.md section
// 2, the hub's server/checker.mjs writes it into the checker's own
// settings file). The checker checks its own copy of a commit; it never
// writes into the worker's folder, the project's folder or Ravenry's data.
// This refuses a tool call that names one of those folders (--deny),
// unless the path is inside its own copy (--allow):
//
//   - Edit, Write, MultiEdit, NotebookEdit: the file they write;
//   - Bash: the folder it runs in, and every word of the command that is a
//     path (absolute, ~/..., $HOME/..., or relative to its folder: ../..);
//
// Reading tools pass. A refusal exits 2 with why on standard error, which
// Claude Code takes as "blocked" and shows the model. It is one of the
// checker's guards, never the only one: the hub also runs the checker
// without edit tools, in a sandbox on macOS, and the daemon refuses its
// typing into panes it did not start.
//
// The same judge serves every assistant the checker runs on
// (hub/server/checkerrunners.mjs): OpenCode's plugin hands it the call in
// Claude Code's words; Antigravity CLI's PreToolUse hook (--format
// antigravity) gives `toolCall` {name, args} and takes a decision on
// standard output ({"decision":"allow"} or "deny" with its reason; nothing
// at all refuses the call there). --no-edit refuses every edit or write
// tool wherever it writes: the checker reads and runs, never edits.

const guardUsage = `usage: ravenryd guard --deny DIR [--deny DIR]... [--allow DIR]... [--no-edit] [--format claude|antigravity]
  reads a PreToolUse hook's JSON on standard input; exits 2 to refuse (antigravity: a decision on standard output)`

func cmdGuard(in []string) error {
	a, err := parse(in, specOf("guard"))
	if err != nil {
		return err
	}
	deny := a.lists["deny"]
	if len(deny) == 0 {
		return fmt.Errorf("%s", guardUsage)
	}
	format := a.values["format"]
	if format != "" && format != "claude" && format != "antigravity" {
		return fmt.Errorf("--format is claude or antigravity")
	}
	raw, _ := io.ReadAll(io.LimitReader(os.Stdin, maxHookInput))
	var input struct {
		Tool     string         `json:"tool_name"`
		Input    map[string]any `json:"tool_input"`
		Cwd      string         `json:"cwd"`
		ToolCall struct {
			Name string         `json:"name"`
			Args map[string]any `json:"args"`
		} `json:"toolCall"`
	}
	if json.Unmarshal(bytes.TrimSpace(raw), &input) != nil {
		if format == "antigravity" {
			fmt.Println(`{"decision":"allow"}`)
		}
		return nil // not a hook's input: nothing to judge
	}
	tool, args := input.Tool, input.Input
	if format == "antigravity" || (tool == "" && input.ToolCall.Name != "") {
		tool, args = antigravityCall(input.ToolCall.Name, input.ToolCall.Args)
	}
	g := guard{deny: cleanAll(deny), allow: cleanAll(a.lists["allow"]), home: os.Getenv("HOME"), cwd: input.Cwd, noEdit: a.bools["no-edit"]}
	if c, _ := args["cwd"].(string); c != "" {
		g.cwd = c
	}
	if g.cwd == "" {
		g.cwd, _ = os.Getwd()
	}
	why := g.judge(tool, args)
	said := ""
	if why != "" {
		said = fmt.Sprintf("Refused by Ravenry's checker guard: %s. The checker works only in its own copy%s; it never writes into the worker's folder, the project's or Ravenry's data.", why, g.allowSaid())
	}
	if format == "antigravity" {
		out := map[string]string{"decision": "allow"}
		if why != "" {
			out = map[string]string{"decision": "deny", "reason": said}
		}
		b, _ := json.Marshal(out)
		fmt.Println(string(b))
		return nil
	}
	if why != "" {
		fmt.Fprintln(os.Stderr, said)
		return exitCode(2)
	}
	return nil
}

// antigravityCall puts an Antigravity CLI tool call in Claude Code's words:
// run_command (CommandLine, Cwd) is Bash, its edit tools (TargetFile) are
// Write; the rest are read as they are (and pass).
func antigravityCall(name string, args map[string]any) (string, map[string]any) {
	str := func(k string) string { s, _ := args[k].(string); return s }
	switch name {
	case "run_command", "send_command_input":
		return "Bash", map[string]any{"command": str("CommandLine"), "cwd": str("Cwd")}
	case "write_to_file", "replace_file_content", "multi_replace_file_content", "create_file", "edit_file", "delete_file":
		f := str("TargetFile")
		if f == "" {
			f = str("AbsolutePath")
		}
		return "Write", map[string]any{"file_path": f}
	}
	return name, args
}

type guard struct {
	deny, allow []string
	home, cwd   string
	noEdit      bool
}

func cleanAll(in []string) []string {
	var out []string
	for _, d := range in {
		if d == "" {
			continue
		}
		c := filepath.Clean(d)
		out = append(out, c)
		if r := realish(c); r != c {
			out = append(out, r)
		}
	}
	return out
}

// realish resolves symlinks in the longest part of p that exists (/tmp is
// /private/tmp on macOS), keeping the rest as written.
func realish(p string) string {
	p = filepath.Clean(p)
	rest := ""
	cur := p
	for {
		if r, err := filepath.EvalSymlinks(cur); err == nil {
			if rest == "" {
				return r
			}
			return filepath.Join(r, rest)
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			return p
		}
		if rest == "" {
			rest = filepath.Base(cur)
		} else {
			rest = filepath.Join(filepath.Base(cur), rest)
		}
		cur = parent
	}
}

func within(p, dir string) bool {
	return p == dir || strings.HasPrefix(p, strings.TrimSuffix(dir, "/")+"/")
}

func (g guard) allowSaid() string {
	if len(g.allow) == 0 {
		return ""
	}
	return " (" + g.allow[0] + ")"
}

// closed says whether a path is in a denied folder and not in an allowed one.
func (g guard) closed(p string) (string, bool) {
	for _, c := range []string{filepath.Clean(p), realish(p)} {
		allowed := false
		for _, a := range g.allow {
			if within(c, a) {
				allowed = true
			}
		}
		if allowed {
			continue
		}
		for _, d := range g.deny {
			if within(c, d) {
				return d, true
			}
		}
	}
	return "", false
}

// abs makes a word of a command a path, when it is one: absolute, from the
// home folder, or relative with a slash or a dot (../x, ./x, src/x).
func (g guard) abs(w string) (string, bool) {
	w = strings.Trim(w, `"'`)
	if w == "" || strings.Contains(w, "://") {
		return "", false
	}
	for _, h := range []string{"~/", "$HOME/", "${HOME}/"} {
		if strings.HasPrefix(w, h) && g.home != "" {
			return filepath.Join(g.home, w[len(h):]), true
		}
	}
	if w == "~" || w == "$HOME" || w == "${HOME}" {
		return g.home, g.home != ""
	}
	if filepath.IsAbs(w) {
		return w, true
	}
	if w == "." || w == ".." || strings.Contains(w, "/") {
		return filepath.Join(g.cwd, w), true
	}
	return "", false
}

// words splits a shell command into the words that may be paths: on spaces
// and the shell's operators, and on "=" (--out=/x, VAR=/x).
func words(cmd string) []string {
	return strings.FieldsFunc(cmd, func(r rune) bool {
		return strings.ContainsRune(" \t\n\r;|&()<>`=,{}", r)
	})
}

func (g guard) judge(tool string, in map[string]any) string {
	str := func(k string) string { s, _ := in[k].(string); return s }
	switch tool {
	case "Edit", "Write", "MultiEdit", "NotebookEdit":
		if g.noEdit {
			return fmt.Sprintf("%s edits files, and the checker reads and runs only", tool)
		}
		f := str("file_path")
		if f == "" {
			f = str("notebook_path")
		}
		if f == "" {
			return ""
		}
		if !filepath.IsAbs(f) {
			f = filepath.Join(g.cwd, f)
		}
		if d, ok := g.closed(f); ok {
			return fmt.Sprintf("%s would write %s, inside %s", tool, f, d)
		}
	case "Bash":
		if d, ok := g.closed(g.cwd); ok {
			return fmt.Sprintf("the command would run in %s, inside %s", g.cwd, d)
		}
		cmd := str("command")
		for _, w := range words(cmd) {
			p, ok := g.abs(w)
			if !ok {
				continue
			}
			if d, ok := g.closed(p); ok {
				return fmt.Sprintf("the command names %s, inside %s", p, d)
			}
		}
	}
	return ""
}
