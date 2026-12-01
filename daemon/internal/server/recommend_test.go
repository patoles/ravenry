package server

import (
	"os"
	"path/filepath"
	"testing"

	"ravenryd/internal/client"
	"ravenryd/internal/proto"
)

func TestCutMark(t *testing.T) {
	for in, want := range map[string]string{
		"The notes it hears (recommended)": "The notes it hears",
		"Diagram (Recommended)":            "Diagram",
		"Staff (MY PICK)":                  "Staff",
		"Letters [my pick]":                "Letters",
		"(recommended)":                    "(recommended)",
		"Recommended settings":             "Recommended settings",
	} {
		got, _ := CutMark(in)
		if got != want {
			t.Errorf("CutMark(%q) = %q, want %q", in, got, want)
		}
	}
}

// The recommended mark: by index with why, or read from a label's
// "(recommended)" ending (cut from it); on an ask and on a pick; refused
// out of range, on an approve, and as why with no mark.
func TestCheckpointRecommended(t *testing.T) {
	d := startDaemon(t)
	agent := d.dial(client.Options{Name: "agent"})
	cp := newCheckpoint(t, agent, map[string]any{"kind": "ask", "title": "What should the readout show?", "options": []string{"The closest chord", "The notes it hears", "Nothing"}, "recommended": 1, "because": "It never names a chord wrong."})
	if cp.Recommended == nil || *cp.Recommended != 1 || cp.Because != "It never names a chord wrong." {
		t.Fatalf("by index: %+v", cp)
	}
	cp = newCheckpoint(t, agent, map[string]any{"kind": "ask", "title": "Which?", "options": []string{"One", "Two (Recommended)", "Three (my pick)"}})
	if cp.Recommended == nil || *cp.Recommended != 1 || cp.Options[1] != "Two" || cp.Options[2] != "Three" || cp.Because != "" {
		t.Fatalf("from a label: %+v", cp)
	}
	// The flag wins over a label's words; the words are cut all the same.
	cp = newCheckpoint(t, agent, map[string]any{"kind": "ask", "title": "Which?", "options": []string{"One (recommended)", "Two"}, "recommended": 1})
	if *cp.Recommended != 1 || cp.Options[0] != "One" {
		t.Fatalf("flag over label: %+v", cp)
	}
	dir := t.TempDir()
	var files []string
	for _, n := range []string{"a.png", "b.png", "c.png"} {
		f := filepath.Join(dir, n)
		os.WriteFile(f, []byte("\x89PNG\r\n\x1a\n"), 0o600)
		files = append(files, f)
	}
	pk := newCheckpoint(t, agent, map[string]any{"kind": "pick", "title": "Which readout?", "variants": []map[string]any{{"label": "Letters", "path": files[0]}, {"label": "Diagram (recommended)", "path": files[1]}, {"label": "Staff", "path": files[2]}}, "because": "Six strings at a glance."})
	if pk.Recommended == nil || *pk.Recommended != 1 || pk.Variants[1].Label != "Diagram" || pk.Because != "Six strings at a glance." {
		t.Fatalf("pick: %+v", pk)
	}
	a := answer(t, agent, map[string]any{"checkpoint": pk.ID, "pick": map[string]any{"label": "Diagram"}})
	if a.Answer == nil || a.Answer.Pick == nil || a.Answer.Pick.Label != "Diagram" {
		t.Fatalf("picked by its cut label: %+v", a.Answer)
	}
	for _, bad := range []map[string]any{
		{"kind": "ask", "title": "Q", "options": []string{"A", "B"}, "recommended": 2},
		{"kind": "ask", "title": "Q", "options": []string{"A", "B"}, "because": "no mark"},
		{"kind": "approve", "title": "Run", "command": "true", "recommended": 0},
	} {
		if e := callErr(t, agent, "checkpoint.new", bad); e.Code != proto.CodeBadRequest {
			t.Fatalf("%v: %s", bad, e.Code)
		}
	}
}
