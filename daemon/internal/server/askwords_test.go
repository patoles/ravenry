package server

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"ravenryd/internal/client"
)

// Every ask takes the person's own words, free_text or not: each card has
// a box for them (an options-only ask answered "Show me" on the phone was
// refused, 2026-12-01). The agent waiting on it gets the words.
func TestAskTakesWordsWithoutFreeText(t *testing.T) {
	d := startDaemon(t)
	agent := d.dial(client.Options{Name: "agent"})
	person := d.dial(client.Options{Name: "app"})
	cp := newCheckpoint(t, agent, map[string]any{"kind": "ask", "title": "Rising bars: keep the smooth bar or the bands?", "options": []string{"Keep the smooth bar", "Keep the bands"}})
	if cp.FreeText {
		t.Fatalf("an options-only ask: %+v", cp)
	}
	got := waitCheckpoint(t, agent, cp.ID)
	a := answer(t, person, map[string]any{"checkpoint": cp.ID, "text": "Show me", "by": "phone"})
	if a.State != "answered" || a.Answer.Text == nil || *a.Answer.Text != "Show me" || a.Answer.Choice != nil {
		t.Fatalf("answered in words: %+v", a.Answer)
	}
	if w := <-got; w.Answer == nil || w.Answer.Text == nil || *w.Answer.Text != "Show me" {
		t.Fatalf("the agent got %+v", w.Answer)
	}
}

// A long text pasted whole as the answer (2026-12-06: the 4 KiB cap went, as
// Talk's and a session chat's did): 150 KiB of words on an ask and as a
// pick's note reach the agent whole; past maxAnswerText it is refused in
// words and the card stays open.
func TestCardTakesLongWords(t *testing.T) {
	d := startDaemon(t)
	agent := d.dial(client.Options{Name: "agent"})
	person := d.dial(client.Options{Name: "app"})
	long := func(n int) string {
		s := strings.Repeat("Keep the bands, but softer: “less contrast”, café tones.\n", n/60+1)
		return s[:n]
	}
	words := long(150 << 10)
	cp := newCheckpoint(t, agent, map[string]any{"kind": "ask", "title": "Keep the smooth bar or the bands?", "options": []string{"Keep the smooth bar", "Keep the bands"}})
	got := waitCheckpoint(t, agent, cp.ID)
	if a := answer(t, person, map[string]any{"checkpoint": cp.ID, "text": words}); a.State != "answered" || a.Answer.Text == nil || *a.Answer.Text != words {
		t.Fatalf("150 KiB of words: %s", a.State)
	}
	if w := <-got; w.Answer == nil || w.Answer.Text == nil || *w.Answer.Text != words {
		t.Fatal("the agent did not get the words whole")
	}
	over := newCheckpoint(t, agent, map[string]any{"kind": "ask", "title": "And the colours?", "options": []string{"Warm", "Cold"}})
	err := person.Call(ctx(t), "checkpoint.answer", map[string]any{"checkpoint": over.ID, "text": long(maxAnswerText + 1)}, nil)
	if err == nil || !strings.Contains(err.Error(), "text is at most 204800 bytes") {
		t.Fatalf("past the cap: %v", err)
	}
	dir := t.TempDir()
	var vs []map[string]any
	for _, n := range []string{"a", "b"} {
		f := filepath.Join(dir, n+".png")
		os.WriteFile(f, []byte("\x89PNG\r\n\x1a\n"), 0o600)
		vs = append(vs, map[string]any{"label": strings.ToUpper(n), "path": f})
	}
	pk := newCheckpoint(t, agent, map[string]any{"kind": "pick", "title": "Which header?", "variants": vs})
	if a := answer(t, person, map[string]any{"checkpoint": pk.ID, "pick": map[string]any{"label": "B", "note": words}}); a.State != "answered" || a.Answer.Pick == nil || a.Answer.Pick.Note != words {
		t.Fatalf("a pick with 150 KiB of note: %s", a.State)
	}
}
