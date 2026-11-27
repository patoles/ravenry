package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// ravenry checks: the outcome and the checks go to the hub as given (it
// judges the caller's pane itself, so the request names none); a refusal is
// said in the hub's words; outside a pane, with no outcome or no check, or
// with more than twelve, nothing is sent. The guide tells agents how to answer.
func TestChecksFromTheCommandLine(t *testing.T) {
	e := newEnv(t)
	var got []map[string]any
	refuse := false
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.Path != "/api/desk/checks" || r.Header.Get("X-Ravenry") != "1" {
			http.NotFound(w, r)
			return
		}
		var b map[string]any
		raw, _ := io.ReadAll(r.Body)
		json.Unmarshal(raw, &b)
		got = append(got, b)
		if refuse {
			w.WriteHeader(403)
			w.Write([]byte(`{"error":"Nobody asked this session for its done-when."}`))
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"ok": true, "checks": len(b["checks"].([]any))})
	}))
	defer hub.Close()
	e.vars = append(e.vars, "RAVENRY_HUB_URL="+hub.URL)
	// Outside a pane: refused here, nothing sent.
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "checks", "--outcome", "Jumps feel fair", "A test passes")); code == 0 || !strings.Contains(errs, "in its own Ravenry pane") || len(got) != 0 {
		t.Fatalf("outside a pane: %d %q %v", code, errs, got)
	}
	e.vars = append(e.vars, "RAVENRY_PANE=pabcdefg")
	out, errs, code := runCmd(t, e.ravenry("0.2.0", "checks", "--outcome", "Jumps off ledges feel fair", "A jump up to 90 ms after a ledge fires", "  ", "All tests pass, 48 or more"))
	if code != 0 || len(got) != 1 || got[0]["outcome"] != "Jumps off ledges feel fair" || len(got[0]["checks"].([]any)) != 2 || got[0]["checks"].([]any)[1] != "All tests pass, 48 or more" || got[0]["pane"] != nil {
		t.Fatalf("checks: %d %q %q %v", code, out, errs, got)
	}
	if !strings.Contains(out, "2 checks are on the person's Desk") {
		t.Fatalf("what it prints: %q", out)
	}
	refuse = true
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "checks", "--outcome", "x", "y")); code == 0 || !strings.Contains(errs, "Nobody asked this session for its done-when.") {
		t.Fatalf("refused: %d %q", code, errs)
	}
	n := len(got)
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "checks", "A check with no outcome")); code == 0 || !strings.Contains(errs, "usage: ravenry checks --outcome") || len(got) != n {
		t.Fatalf("no outcome: %d %q", code, errs)
	}
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "checks", "--outcome", "x")); code == 0 || !strings.Contains(errs, "usage:") || len(got) != n {
		t.Fatalf("no check: %d %q", code, errs)
	}
	many := []string{"checks", "--outcome", "x"}
	for i := 0; i < 13; i++ {
		many = append(many, "c")
	}
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", many...)); code == 0 || !strings.Contains(errs, "12 checks at most") || len(got) != n {
		t.Fatalf("thirteen: %d %q", code, errs)
	}
	g := strings.Join(strings.Fields(skillText()), " ")
	for _, c := range []string{"ravenry checks --outcome", "3 to 6 checks a checker could prove", "only draft them"} {
		if !strings.Contains(g, c) {
			t.Errorf("the guide does not say %q", c)
		}
	}
}
