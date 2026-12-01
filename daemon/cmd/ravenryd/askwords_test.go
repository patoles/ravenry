package main

import (
	"context"
	"testing"
	"time"

	"ravenryd/internal/proto"
)

// `ravenry ask` with options only, answered in the person's own words (the
// card's box, or `checkpoint ID --answer` with words that are no option):
// it prints the words and exits 0, as a --text answer does.
func TestAskAnsweredInWordsFromTheCommandLine(t *testing.T) {
	e := newEnv(t)
	e.serve("0.2.0")
	c := personConn(t, e)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	done := startCmd(t, e.ravenry("0.2.0", "ask", "Keep the smooth bar or the bands?", "--option", "Keep the smooth bar", "--option", "Keep the bands"))
	var cp proto.Checkpoint
	for cp.ID == "" {
		var l proto.CheckpointListResult
		c.Call(ctx, "checkpoint.list", map[string]any{}, &l)
		for _, x := range l.Checkpoints {
			if x.Kind == "ask" && x.State == "open" {
				cp = x
			}
		}
		if ctx.Err() != nil {
			t.Fatal("no ask checkpoint")
		}
		time.Sleep(50 * time.Millisecond)
	}
	e.ok("0.2.0", "checkpoint", cp.ID, "--answer", "Show me")
	out, code := done()
	if code != 0 || lastLine(out) != "Show me" {
		t.Fatalf("ask printed %q (%d)", out, code)
	}
}
