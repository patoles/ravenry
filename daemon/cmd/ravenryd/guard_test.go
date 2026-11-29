package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The checker's guard (guard.go): a tool call that names the worker's
// folder, the project's or Ravenry's data is refused, its own copy allowed
// even inside a denied folder; reading passes.
func TestGuardRefusesTheWorkersTree(t *testing.T) {
	root := t.TempDir()
	worker := filepath.Join(root, "notes-app")
	data := filepath.Join(root, "ravenry-home")
	copyDir := filepath.Join(data, "checks", "w1-cr1")
	for _, d := range []string{worker, copyDir} {
		os.MkdirAll(d, 0o755)
	}
	g := guard{deny: cleanAll([]string{worker, data}), allow: cleanAll([]string{copyDir}), home: root, cwd: copyDir}
	cases := []struct {
		tool  string
		in    map[string]any
		block bool
	}{
		{"Bash", map[string]any{"command": "echo x > " + filepath.Join(worker, "app.js")}, true},
		{"Bash", map[string]any{"command": "cd ../../../notes-app && git commit -am x"}, true},
		{"Bash", map[string]any{"command": "git -C ~/notes-app checkout main"}, true},
		{"Bash", map[string]any{"command": "node x.js --out=" + filepath.Join(data, "proofs", "w1", "proofs.json")}, true},
		{"Bash", map[string]any{"command": "npm test 2>&1 | tee out/test.log"}, false},
		{"Bash", map[string]any{"command": "node " + filepath.Join(copyDir, "flows", "a.mjs") + " > /tmp/x.log"}, false},
		{"Write", map[string]any{"file_path": filepath.Join(worker, "BRIEF.md")}, true},
		{"Edit", map[string]any{"file_path": "src/a.js"}, false},
		{"Read", map[string]any{"file_path": filepath.Join(worker, "app.js")}, false},
	}
	for _, c := range cases {
		why := g.judge(c.tool, c.in)
		if (why != "") != c.block {
			t.Errorf("%s %v: refused %q, want refused %v", c.tool, c.in, why, c.block)
		}
	}
	// Run from the worker's folder: refused, whatever the command.
	g.cwd = worker
	if why := g.judge("Bash", map[string]any{"command": "ls"}); !strings.Contains(why, "would run in") {
		t.Errorf("a command run in the worker's folder: %q", why)
	}
}

// Every assistant the checker runs on: --no-edit refuses an edit tool
// anywhere; Antigravity CLI's calls are read in Claude Code's words.
func TestGuardOtherAssistants(t *testing.T) {
	root := t.TempDir()
	worker := filepath.Join(root, "notes-app")
	copyDir := filepath.Join(root, "data", "checks", "w1-cr1")
	for _, d := range []string{worker, copyDir} {
		os.MkdirAll(d, 0o755)
	}
	g := guard{deny: cleanAll([]string{worker}), allow: cleanAll([]string{copyDir}), home: root, cwd: copyDir, noEdit: true}
	if why := g.judge("Edit", map[string]any{"file_path": filepath.Join(copyDir, "a.js")}); why == "" {
		t.Errorf("--no-edit: an edit in its own copy passed")
	}
	tool, in := antigravityCall("run_command", map[string]any{"CommandLine": "echo x > " + filepath.Join(worker, "a.js"), "Cwd": copyDir})
	if tool != "Bash" || g.judge(tool, in) == "" {
		t.Errorf("antigravity run_command into the worker's folder: %s %v passed", tool, in)
	}
	tool, in = antigravityCall("run_command", map[string]any{"CommandLine": "npm test", "Cwd": copyDir})
	if g.judge(tool, in) != "" {
		t.Errorf("antigravity run_command in its copy was refused")
	}
	tool, in = antigravityCall("write_to_file", map[string]any{"TargetFile": filepath.Join(copyDir, "x.md")})
	if tool != "Write" || g.judge(tool, in) == "" {
		t.Errorf("antigravity write_to_file passed with --no-edit")
	}
	if tool, in := antigravityCall("view_file", map[string]any{"AbsolutePath": filepath.Join(worker, "a.js")}); g.judge(tool, in) != "" {
		t.Errorf("antigravity view_file was refused")
	}
}
