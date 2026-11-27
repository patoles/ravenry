package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// ravenry next: the words go to the hub on one line (it judges the caller's
// pane itself, so the request names none); --clear sends only that; a
// refusal is said in the hub's words; outside a pane, with no words, with
// words and --clear, or with too many, nothing is sent. The guide tells
// agents when to use it.
func TestNextFromTheCommandLine(t *testing.T) {
	e := newEnv(t)
	var got []map[string]any
	refuse := false
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.Path != "/api/desk/next" || r.Header.Get("X-Ravenry") != "1" {
			http.NotFound(w, r)
			return
		}
		var b map[string]any
		raw, _ := io.ReadAll(r.Body)
		json.Unmarshal(raw, &b)
		got = append(got, b)
		if refuse {
			w.WriteHeader(403)
			w.Write([]byte(`{"error":"Only a session on the board can say what the person does next, from its own pane."}`))
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"ok": true, "cleared": b["clear"] == true})
	}))
	defer hub.Close()
	e.vars = append(e.vars, "RAVENRY_HUB_URL="+hub.URL)
	// Outside a pane: refused here, nothing sent.
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "next", "Quit Ravenry and open it again")); code == 0 || !strings.Contains(errs, "in its own Ravenry pane") || len(got) != 0 {
		t.Fatalf("outside a pane: %d %q %v", code, errs, got)
	}
	e.vars = append(e.vars, "RAVENRY_PANE=pabcdefg")
	out, errs, code := runCmd(t, e.ravenry("0.2.0", "next", "When 0.1.85 is ready,", " quit Ravenry\n and open it again"))
	if code != 0 || len(got) != 1 || got[0]["text"] != "When 0.1.85 is ready, quit Ravenry and open it again" || got[0]["pane"] != nil || got[0]["clear"] != nil {
		t.Fatalf("next: %d %q %q %v", code, out, errs, got)
	}
	if !strings.Contains(out, "Needs you next") {
		t.Fatalf("what it prints: %q", out)
	}
	out, errs, code = runCmd(t, e.ravenry("0.2.0", "next", "--clear"))
	if code != 0 || len(got) != 2 || got[1]["clear"] != true || got[1]["text"] != nil || !strings.Contains(out, "Taken back") {
		t.Fatalf("--clear: %d %q %q %v", code, out, errs, got)
	}
	refuse = true
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "next", "x")); code == 0 || !strings.Contains(errs, "from its own pane") {
		t.Fatalf("refused: %d %q", code, errs)
	}
	n := len(got)
	for _, in := range [][]string{{"next"}, {"next", "   "}, {"next", "--clear", "words too"}} {
		if _, errs, code := runCmd(t, e.ravenry("0.2.0", in...)); code == 0 || !strings.Contains(errs, "usage: ravenry next") || len(got) != n {
			t.Fatalf("%q: %d %q", in, code, errs)
		}
	}
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "next", strings.Repeat("a", 301))); code == 0 || !strings.Contains(errs, "300 bytes at most") || len(got) != n {
		t.Fatalf("too long: %d %q", code, errs)
	}
	g := strings.Join(strings.Fields(skillText()), " ")
	for _, c := range []string{"When the next step is the person's", "ravenry next \"WHAT THEY DO NEXT\"", "ravenry next --clear"} {
		if !strings.Contains(g, c) {
			t.Errorf("the guide does not say %q", c)
		}
	}
}
