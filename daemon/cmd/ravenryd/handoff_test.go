package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// ravenry handoff: one POST to the hub (it judges the caller's pane itself,
// so the request names none), with --why when given; it prints the hub's
// words, and the hook's own request under them when the hand-off is not
// written yet; a refusal is said in the hub's words; outside a pane, with
// arguments, or with too long a --why, nothing is sent. The guide and help
// tell agents when to use it.
func TestHandoffFromTheCommandLine(t *testing.T) {
	e := newEnv(t)
	var got []map[string]any
	written, refuse := true, false
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.Path != "/api/desk/handoff" || r.Header.Get("X-Ravenry") != "1" {
			http.NotFound(w, r)
			return
		}
		var b map[string]any
		raw, _ := io.ReadAll(r.Body)
		json.Unmarshal(raw, &b)
		got = append(got, b)
		if refuse {
			w.WriteHeader(403)
			w.Write([]byte(`{"error":"Only a session on the board can ask for its own fresh session, from its own pane: run ravenry handoff there."}`))
			return
		}
		if written {
			json.NewEncoder(w).Encode(map[string]any{"ok": true, "state": "queued", "written": true, "say": "Your hand-off is written. When this turn ends, Ravenry opens a fresh session."})
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"ok": true, "state": "queued", "written": false, "say": "Your hand-off is not written yet, so nothing starts.", "ask": "1. Write the hand-off."})
	}))
	defer hub.Close()
	e.vars = append(e.vars, "RAVENRY_HUB_URL="+hub.URL)
	// Outside a pane: refused here, nothing sent.
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "handoff")); code == 0 || !strings.Contains(errs, "in its own Ravenry pane") || len(got) != 0 {
		t.Fatalf("outside a pane: %d %q %v", code, errs, got)
	}
	e.vars = append(e.vars, "RAVENRY_PANE=pabcdefg")
	out, errs, code := runCmd(t, e.ravenry("0.2.0", "handoff", "--why", "new MCP tools\n load only at start"))
	if code != 0 || len(got) != 1 || got[0]["why"] != "new MCP tools load only at start" || got[0]["pane"] != nil {
		t.Fatalf("written: %d %q %q %v", code, out, errs, got)
	}
	if !strings.Contains(out, "Your hand-off is written") || strings.Contains(out, "Write the hand-off") {
		t.Fatalf("written, what it prints: %q", out)
	}
	written = false
	out, errs, code = runCmd(t, e.ravenry("0.2.0", "handoff"))
	if code != 0 || len(got) != 2 || got[1]["why"] != nil || !strings.Contains(out, "not written yet") || !strings.Contains(out, "1. Write the hand-off.") {
		t.Fatalf("not written: %d %q %q %v", code, out, errs, got)
	}
	refuse = true
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "handoff")); code == 0 || !strings.Contains(errs, "from its own pane") {
		t.Fatalf("refused: %d %q", code, errs)
	}
	n := len(got)
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "handoff", "now")); code == 0 || !strings.Contains(errs, "usage: ravenry handoff") || len(got) != n {
		t.Fatalf("an argument: %d %q", code, errs)
	}
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "handoff", "--why", strings.Repeat("a", 201))); code == 0 || !strings.Contains(errs, "200 bytes at most") || len(got) != n {
		t.Fatalf("too long: %d %q", code, errs)
	}
	g := strings.Join(strings.Fields(skillText()), " ")
	for _, c := range []string{"When you need a fresh session", "ravenry handoff --why", "Never ask the person to start a new session or paste a prompt"} {
		if !strings.Contains(g, c) {
			t.Errorf("the guide does not say %q", c)
		}
	}
	if h := usageText("ravenry"); !strings.Contains(h, "ravenry handoff\n") || !strings.Contains(h, "--why TEXT") {
		t.Errorf("help does not list ravenry handoff: %q", h)
	}
}
