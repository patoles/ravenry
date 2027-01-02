package main

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"ravenryd/internal/proto"
)

func TestRecommendedIndex(t *testing.T) {
	opts := []string{"The closest chord", "The notes it hears", "Nothing (my pick)"}
	for rec, want := range map[string]int{"B": 1, "b": 1, "2": 1, "The notes it hears": 1, "the notes it hears": 1, "C": 2, "Nothing": 2, "D": -1, "4": -1, "Other": -1} {
		if got := recommendedIndex(rec, opts, false); got != want {
			t.Errorf("ask %q: %d, want %d", rec, got, want)
		}
	}
	// A pick names a variant by its label first: "B" is the label B, wherever it is.
	labels := []string{"C", "B", "A"}
	if got := recommendedIndex("B", labels, true); got != 1 {
		t.Errorf("pick by label: %d", got)
	}
	if got := recommendedIndex("Diagram", []string{"Letters", "Diagram"}, true); got != 1 {
		t.Errorf("pick by a word label: %d", got)
	}
}

// ravenry ask --recommended B --because ... and ravenry pick --recommended
// LABEL reach the daemon's card as its index and why; --because alone and
// a letter past the options are refused before anything is asked.
func TestAskAndPickRecommendedFromTheCommandLine(t *testing.T) {
	e := newEnv(t)
	e.serve("0.2.0")
	c := personConn(t, e)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	open := func(kind string) proto.Checkpoint {
		for {
			var l proto.CheckpointListResult
			c.Call(ctx, "checkpoint.list", map[string]any{}, &l)
			for _, x := range l.Checkpoints {
				if x.Kind == kind && x.State == "open" {
					return x
				}
			}
			if ctx.Err() != nil {
				t.Fatalf("no %s checkpoint", kind)
			}
			time.Sleep(50 * time.Millisecond)
		}
	}
	done := startCmd(t, e.ravenry("0.2.0", "ask", "What should the readout show?", "--option", "The closest chord", "--option", "The notes it hears", "--option", "Nothing", "--recommended", "B", "--because", "It never names a chord wrong."))
	cp := open("ask")
	if cp.Recommended == nil || *cp.Recommended != 1 || cp.Because != "It never names a chord wrong." {
		t.Fatalf("ask: %+v", cp)
	}
	e.ok("0.2.0", "checkpoint", cp.ID, "--answer", "2")
	if out, code := done(); code != 0 || lastLine(out) != "The notes it hears" {
		t.Fatalf("ask printed %q (%d)", out, code)
	}
	// The older words in a label: read as the mark, cut from what is printed.
	done = startCmd(t, e.ravenry("0.2.0", "ask", "Which?", "--option", "One", "--option", "Two (Recommended)"))
	cp = open("ask")
	if cp.Recommended == nil || *cp.Recommended != 1 || cp.Options[1] != "Two" {
		t.Fatalf("ask from a label: %+v", cp)
	}
	e.ok("0.2.0", "checkpoint", cp.ID, "--answer", "Two (Recommended)")
	if out, code := done(); code != 0 || lastLine(out) != "Two" {
		t.Fatalf("ask printed %q (%d)", out, code)
	}
	var pics []string
	for _, n := range []string{"letters.png", "diagram.png", "staff.png"} {
		f := filepath.Join(e.dir, n)
		os.WriteFile(f, []byte("\x89PNG\r\n\x1a\n"), 0o600)
		pics = append(pics, f)
	}
	done = startCmd(t, e.ravenry("0.2.0", "pick", "Which chord readout?", "--variant", "Letters="+pics[0], "--variant", "Diagram="+pics[1], "--variant", "Staff="+pics[2], "--recommended", "Diagram", "--because", "Six strings at a glance."))
	pk := open("pick")
	if pk.Recommended == nil || *pk.Recommended != 1 || pk.Because != "Six strings at a glance." {
		t.Fatalf("pick: %+v", pk)
	}
	var r proto.CheckpointResult
	if err := c.Call(ctx, "checkpoint.answer", map[string]any{"checkpoint": pk.ID, "pick": map[string]any{"label": "Staff"}}, &r); err != nil {
		t.Fatal(err)
	}
	if out, code := done(); code != 0 || lastLine(out) != "Staff" {
		t.Fatalf("pick printed %q (%d)", out, code)
	}
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "ask", "Q", "--option", "A", "--because", "why")); code == 0 || !strings.Contains(errs, "--recommended") {
		t.Fatalf("--because alone: %d %s", code, errs)
	}
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "ask", "Q", "--option", "A", "--option", "B", "--recommended", "D")); code == 0 || !strings.Contains(errs, "--recommended") {
		t.Fatalf("a letter past the options: %d %s", code, errs)
	}
}

// lastLine: what a command printed last (its stderr's waiting line comes first).
func lastLine(out string) string {
	ls := strings.Split(strings.TrimSpace(out), "\n")
	return strings.TrimSpace(ls[len(ls)-1])
}

// ravenry ask --about B=... puts one line under that option, in the
// options' order; a letter past the options and a line without a letter
// are refused before anything is asked.
func TestAskAbout(t *testing.T) {
	opts := []string{"Monday", "Today"}
	p := map[string]any{}
	a := &args{lists: map[string][]string{"about": {"B=You see the next seven days"}}}
	if err := aboutParams(a, p, opts); err != nil {
		t.Fatal(err)
	}
	if got, _ := p["about"].([]string); len(got) != 2 || got[0] != "" || got[1] != "You see the next seven days" {
		t.Errorf("about: %q", got)
	}
	for _, v := range []string{"C=no such option", "no letter"} {
		if err := aboutParams(&args{lists: map[string][]string{"about": {v}}}, map[string]any{}, opts); err == nil {
			t.Errorf("--about %q was taken", v)
		}
	}
	// An older ravenryd: under the question instead, never lost.
	old := map[string]any{"title": "Which day comes first?", "about": []string{"", "You see the next seven days"}}
	aboutInTitle(old, "0.1.171")
	if _, still := old["about"]; still || old["title"] != "Which day comes first?\nB: You see the next seven days" {
		t.Errorf("older daemon: %v", old)
	}
}
