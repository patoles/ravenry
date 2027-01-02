package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The page docs built into this binary are the ones packages/page-format
// generates from its schema (hub/tools/vendor-page-format.mjs copies them).
func TestPageDocsAreCurrent(t *testing.T) {
	want, err := os.ReadFile("../../../packages/page-format/docs/pages.md")
	if err != nil {
		t.Skip("not in the Ravenry repository")
	}
	if string(want) != pageDocs {
		t.Fatal("cmd/ravenryd/pagedocs.md differs from packages/page-format/docs/pages.md: run node hub/tools/vendor-page-format.mjs")
	}
}

func TestPageDocsTopic(t *testing.T) {
	got, ok := docsTopic(pageDocs, "board")
	if !ok || !strings.HasPrefix(got, "Page files, version 1.\n\n### board\n") || strings.Contains(got, "### table") {
		t.Fatalf("board: %q", got)
	}
	if _, ok := docsTopic(pageDocs, "nothing-like-this"); ok {
		t.Fatal("an unknown topic was found")
	}
	all, _ := docsTopic(pageDocs, "")
	if all != pageDocs {
		t.Fatal("no topic is not the whole docs")
	}
}

// A data folder of its own with no running board never reaches the person's board on the default port.
func TestHubURLOfAnotherFolder(t *testing.T) {
	home, dir := t.TempDir(), t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("MC_HOME", "")
	t.Setenv("RAVENRY_HUB_URL", "")
	for _, c := range []struct{ dir, want string }{
		{"", "http://127.0.0.1:4600"},
		{filepath.Join(home, ".ravenry"), "http://127.0.0.1:4600"},
		{dir, "http://127.0.0.1:1"},
	} {
		t.Setenv("RAVENRY_HOME", c.dir)
		if got := hubURL(); got != c.want {
			t.Errorf("RAVENRY_HOME=%q: %s, want %s", c.dir, got, c.want)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "board.json"), []byte(`{"port":4618}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := hubURL(); got != "http://127.0.0.1:4618" {
		t.Errorf("with its board running: %s", got)
	}
}
