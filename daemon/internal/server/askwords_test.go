package server

import (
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
