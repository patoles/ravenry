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
