package main

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// ravenry proof: the record goes to the hub with its evidence (a picture as
// base64, the output whole, tests before and after, a number with its
// limit), the request names no pane or piece of work (the hub judges the
// caller's pane); a refusal is said in the hub's words; outside a pane, with
// no check, kind or reason, or a bad PASSED/FAILED, nothing is sent. The
// guide tells agents how to prove and that a worker never proves its own work.
func TestProofFromTheCommandLine(t *testing.T) {
	e := newEnv(t)
	var got []map[string]any
	refuse := ""
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.Path != "/api/works/proof" || r.Header.Get("X-Ravenry") != "1" {
			http.NotFound(w, r)
			return
		}
		var b map[string]any
		raw, _ := io.ReadAll(r.Body)
		json.Unmarshal(raw, &b)
		got = append(got, b)
		if refuse != "" {
			w.WriteHeader(403)
			json.NewEncoder(w).Encode(map[string]any{"error": refuse})
			return
		}
		v := b["verdict"]
		reason := b["reason"]
		if b["kind"] == "test" && v == "proven" {
			v, reason = "failed", "x (taken as failed: no test ran after the change)"
		}
		json.NewEncoder(w).Encode(map[string]any{"ok": true, "id": "pf123456789", "check": "The tests pass", "n": 2, "verdict": v, "reason": reason, "work": "Tilt the hull"})
	}))
	defer hub.Close()
	e.vars = append(e.vars, "RAVENRY_HUB_URL="+hub.URL)
	dir := t.TempDir()
	shot := filepath.Join(dir, "a.png")
	png := []byte("\x89PNG\r\n\x1a\nfake")
	os.WriteFile(shot, png, 0o644)
	out := filepath.Join(dir, "run.log")
	os.WriteFile(out, []byte("ok 48 passed\n"), 0o644)
	// Outside a pane: refused here, nothing sent.
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "proof", "pass", "--check", "1", "--kind", "picture", "--reason", "x")); code == 0 || !strings.Contains(errs, "checker's own Ravenry pane") || len(got) != 0 {
		t.Fatalf("outside a pane: %d %q %v", code, errs, got)
	}
	e.vars = append(e.vars, "RAVENRY_PANE=pabcdefg")
	o, errs, code := runCmd(t, e.ravenry("0.2.0", "proof", "pass", "--check", "1", "--kind", "picture", "--reason", "Both show F", "--shot", shot, "--out", out, "--cmd", "node shot.mjs", "--exit", "0", "--reading", "Both show F with mph"))
	if code != 0 || len(got) != 1 {
		t.Fatalf("pass: %d %q %q %v", code, o, errs, got)
	}
	b := got[0]
	pics, _ := b["pictures"].([]any)
	data := ""
	if len(pics) == 1 {
		data, _ = pics[0].(map[string]any)["data"].(string)
	}
	if b["verdict"] != "proven" || b["kind"] != "picture" || b["check"] != "1" || b["reason"] != "Both show F" || data != base64.StdEncoding.EncodeToString(png) ||
		b["output"] != "ok 48 passed\n" || b["cmd"] != "node shot.mjs" || b["exit"] != float64(0) || b["reading"] != "Both show F with mph" || b["pane"] != nil || b["work"] != nil {
		t.Fatalf("what was sent: %v", b)
	}
	if !strings.Contains(o, `pf123456789: check 2 "The tests pass" of "Tilt the hull" is proven`) {
		t.Fatalf("what it prints: %q", o)
	}
	// Tests before and after, a number with its limit; the hub's own verdict said back.
	o, _, code = runCmd(t, e.ravenry("0.2.0", "proof", "pass", "--check", "2", "--kind", "test", "--reason", "x", "--before", "45/3", "--after", "48/0", "--value", "9.4", "--unit", "s", "--limit", "30", "--op", "<="))
	b = got[len(got)-1]
	tests, _ := b["tests"].(map[string]any)
	num, _ := b["number"].(map[string]any)
	if code != 0 || tests == nil || tests["before"].(map[string]any)["failed"] != float64(3) || tests["after"].(map[string]any)["passed"] != float64(48) ||
		num["value"] != 9.4 || num["unit"] != "s" || num["limit"] != float64(30) || num["op"] != "<=" || !strings.Contains(o, "Taken as failed: x (taken as failed: no test ran") {
		t.Fatalf("tests and number: %d %q %v", code, o, b)
	}
	// By hand: unproven with what the person does.
	runCmd(t, e.ravenry("0.2.0", "proof", "unproven", "--check", "3", "--kind", "hand", "--reason", "needs the phone in hand", "--ask", "Flip Dark sync on the phone"))
	if b = got[len(got)-1]; b["verdict"] != "unproven" || b["ask"] != "Flip Dark sync on the phone" {
		t.Fatalf("by hand: %v", b)
	}
	// A record file, the flags over it.
	rec := filepath.Join(dir, "rec.json")
	os.WriteFile(rec, []byte(`{"flow":{"steps":[{"text":"Open","ok":true},{"text":"Tap Settings","ok":false,"saw":"no row"}]},"reason":"from the file"}`), 0o644)
	runCmd(t, e.ravenry("0.2.0", "proof", "fail", "--check", "1", "--kind", "flow", "--reason", "Step 2 failed", "--record", rec))
	if b = got[len(got)-1]; b["verdict"] != "failed" || b["reason"] != "Step 2 failed" || len(b["flow"].(map[string]any)["steps"].([]any)) != 2 {
		t.Fatalf("record: %v", b)
	}
	refuse = "Only the checker of a piece of work can write its proofs, from its own pane."
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "proof", "pass", "--check", "1", "--kind", "number", "--reason", "x", "--value", "3")); code == 0 || !strings.Contains(errs, refuse) {
		t.Fatalf("refused: %d %q", code, errs)
	}
	n := len(got)
	for _, bad := range [][]string{
		{"proof", "pass", "--kind", "picture", "--reason", "x"},
		{"proof", "pass", "--check", "1", "--reason", "x"},
		{"proof", "pass", "--check", "1", "--kind", "test"},
		{"proof", "maybe", "--check", "1", "--kind", "test", "--reason", "x"},
		{"proof", "pass", "--check", "1", "--kind", "test", "--reason", "x", "--before", "45"},
		{"proof", "pass", "--check", "1", "--kind", "number", "--reason", "x", "--value", "fast"},
	} {
		if _, errs, code := runCmd(t, e.ravenry("0.2.0", bad...)); code == 0 || len(got) != n {
			t.Fatalf("%v: %d %q, sent %d", bad, code, errs, len(got)-n)
		}
	}
	g := strings.Join(strings.Fields(skillText()), " ")
	for _, c := range []string{"ravenry proof pass|fail|unproven --check N", "Never ran is a fail, not a pass", "A worker never proves its own work"} {
		if !strings.Contains(g, c) {
			t.Errorf("the guide does not say %q", c)
		}
	}
}

// ravenry proof show ID: the worker a failure was sent back to reads that
// proof whole (docs/CHECKER.md step 5): the check, the verdict and what the
// checker saw, the command, exit and commit, the flow's steps, where its
// output is, and with --output the output itself; a refusal in the hub's
// words. The guide tells a worker how.
func TestProofShowFromTheCommandLine(t *testing.T) {
	e := newEnv(t)
	dir := t.TempDir()
	out := filepath.Join(dir, "pf123456789.log")
	os.WriteFile(out, []byte("step 3: no Settings row\n"), 0o600)
	refuse := ""
	var asked []string
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.URL.Path != "/api/works/proof/show" || r.Header.Get("X-Ravenry") != "1" {
			http.NotFound(w, r)
			return
		}
		asked = append(asked, r.URL.Query().Get("id"))
		if refuse != "" {
			w.WriteHeader(403)
			json.NewEncoder(w).Encode(map[string]any{"error": refuse})
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"ok": true, "id": "pf123456789", "check": "Settings opens from the Projects tab", "n": 3, "work": "Settings screen", "project": "notes-app", "output": out, "pictures": []string{filepath.Join(dir, "end.png")},
			"record": map[string]any{"id": "pf123456789", "kind": "flow", "verdict": "failed", "reason": "Step 3 of 3: no Settings row", "commit": "3f9c2a1", "branch": "ravenry/settings",
				"method": map[string]any{"cmd": "node flows/settings.mjs"}, "run": map[string]any{"exit": 1, "seconds": 4.2},
				"flow": map[string]any{"steps": []any{map[string]any{"text": "Open the app", "ok": true}, map[string]any{"text": "Tap Settings", "ok": false, "saw": "no Settings row"}}}}})
	}))
	defer hub.Close()
	e.vars = append(e.vars, "RAVENRY_HUB_URL="+hub.URL, "RAVENRY_PANE=pabcdefg")
	o, errs, code := runCmd(t, e.ravenry("0.2.0", "proof", "show", "pf123456789"))
	if code != 0 || len(asked) != 1 || asked[0] != "pf123456789" {
		t.Fatalf("show: %d %q %q %v", code, o, errs, asked)
	}
	for _, want := range []string{`pf123456789: check 3 "Settings opens from the Projects tab" of "Settings screen" in notes-app`, "failed, flow: Step 3 of 3: no Settings row", "ran: node flows/settings.mjs", "exit 1, 4.2 s", "at commit 3f9c2a1 on ravenry/settings", "step 2 FAILED: Tap Settings (saw: no Settings row)", "output: " + out, "picture: "} {
		if !strings.Contains(o, want) {
			t.Errorf("show does not say %q:\n%s", want, o)
		}
	}
	if strings.Contains(o, "no Settings row\n\n") || strings.Contains(o, "step 3: no Settings row") {
		t.Errorf("the output printed without --output:\n%s", o)
	}
	o, _, code = runCmd(t, e.ravenry("0.2.0", "proof", "show", "pf123456789", "--output"))
	if code != 0 || !strings.Contains(o, "step 3: no Settings row") {
		t.Fatalf("--output: %d %q", code, o)
	}
	refuse = "Only the sessions of its piece of work (its worker, its checker) and the person read a proof."
	if _, errs, code := runCmd(t, e.ravenry("0.2.0", "proof", "show", "pf123456789")); code == 0 || !strings.Contains(errs, refuse) {
		t.Fatalf("refused: %d %q", code, errs)
	}
	g := strings.Join(strings.Fields(skillText()), " ")
	if !strings.Contains(g, "ravenry proof show ID") {
		t.Errorf("the guide does not say how to read a failed proof")
	}
}
