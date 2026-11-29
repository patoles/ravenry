package main

// ravenry proof: the checker of a piece of work records the proof of one of
// its done-when checks (docs/CHECKER.md): pass, fail, or unproven (it could
// not prove it, or only the person can, by hand). One typed record per call,
// bound to the check and to the commit of the folder it runs in. The hub
// takes it only from the pane named that piece of work's checker (the
// caller's pane as `ravenryd peer` judges it, never one the request names),
// never from a pane of the work's own sessions (hub/server/proofs.mjs).

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
)

// The most of an output file sent, in bytes (the hub keeps 2 MB and says the rest was cut).
const proofOutMax = 8 << 20

// One picture sent, in bytes, and how many.
const proofPicMax = 12 << 20
const proofPicsMax = 6

func cmdProof(in []string) error {
	a, err := parse(in, specOf("proof"))
	if err != nil {
		return err
	}
	usage := errors.New(`usage: ravenry proof pass|fail|unproven --check N --kind picture|flow|test|number|hand --reason "WHAT YOU SAW" [--shot FILE] [--out FILE] [--cmd "..."] [--exit N] [--before P/F --after P/F] [--value N --unit U --limit N] [--ask "..."] [--record FILE]`)
	if len(a.pos) != 1 {
		return usage
	}
	verdict := map[string]string{"pass": "proven", "fail": "failed", "unproven": "unproven"}[a.pos[0]]
	if verdict == "" {
		return usage
	}
	body := map[string]any{}
	// A whole record from a file first (tests, number, flow, compare, reading); the flags win over it.
	if f := a.values["record"]; f != "" {
		raw, err := os.ReadFile(f)
		if err != nil {
			return fmt.Errorf("--record: %v", err)
		}
		if err := json.Unmarshal(raw, &body); err != nil {
			return fmt.Errorf("--record %s is not a JSON object: %v", f, err)
		}
	}
	body["verdict"] = verdict
	for _, k := range []string{"check", "kind", "reason", "ask", "cmd", "reading", "compare", "commit", "branch"} {
		if v := strings.TrimSpace(a.values[k]); v != "" {
			body[k] = v
		}
	}
	if body["check"] == nil || body["kind"] == nil || body["reason"] == nil {
		return usage
	}
	num := func(k string) (float64, bool, error) {
		v := strings.TrimSpace(a.values[k])
		if v == "" {
			return 0, false, nil
		}
		f, err := strconv.ParseFloat(v, 64)
		if err != nil {
			return 0, false, fmt.Errorf("--%s %q is not a number", k, v)
		}
		return f, true, nil
	}
	for _, k := range []string{"exit", "seconds"} {
		f, ok, err := num(k)
		if err != nil {
			return err
		}
		if ok {
			body[k] = f
		}
	}
	// A number against its limit.
	if f, ok, err := num("value"); err != nil {
		return err
	} else if ok {
		n := map[string]any{"value": f}
		if u := strings.TrimSpace(a.values["unit"]); u != "" {
			n["unit"] = u
		}
		if l, ok, err := num("limit"); err != nil {
			return err
		} else if ok {
			n["limit"] = l
		}
		if op := strings.TrimSpace(a.values["op"]); op != "" {
			n["op"] = op
		}
		body["number"] = n
	}
	// Tests before and after: PASSED/FAILED each.
	runOf := func(k string) (map[string]any, error) {
		v := strings.TrimSpace(a.values[k])
		if v == "" {
			return nil, nil
		}
		p, f, ok := strings.Cut(v, "/")
		pn, e1 := strconv.Atoi(strings.TrimSpace(p))
		fn, e2 := strconv.Atoi(strings.TrimSpace(f))
		if !ok || e1 != nil || e2 != nil || pn < 0 || fn < 0 {
			return nil, fmt.Errorf("--%s %q: say PASSED/FAILED, as 45/3", k, v)
		}
		return map[string]any{"passed": pn, "failed": fn}, nil
	}
	before, err := runOf("before")
	if err != nil {
		return err
	}
	after, err := runOf("after")
	if err != nil {
		return err
	}
	if before != nil || after != nil {
		body["tests"] = map[string]any{"before": before, "after": after}
	}
	if f := a.values["out"]; f != "" {
		raw, err := os.ReadFile(f)
		if err != nil {
			return fmt.Errorf("--out: %v", err)
		}
		if len(raw) > proofOutMax {
			raw = append(raw[:proofOutMax:proofOutMax], []byte(fmt.Sprintf("\n[cut by ravenry proof: %d more bytes]\n", len(raw)-proofOutMax))...)
		}
		body["output"] = string(raw)
	}
	shots := a.lists["shot"]
	if len(shots) > proofPicsMax {
		return fmt.Errorf("%d pictures at most", proofPicsMax)
	}
	var pics []map[string]any
	for _, f := range shots {
		st, err := os.Stat(f)
		if err != nil {
			return fmt.Errorf("--shot: %v", err)
		}
		if st.Size() > proofPicMax {
			return fmt.Errorf("--shot %s is %d MB: %d MB at most", f, st.Size()>>20, proofPicMax>>20)
		}
		raw, err := os.ReadFile(f)
		if err != nil {
			return fmt.Errorf("--shot: %v", err)
		}
		pics = append(pics, map[string]any{"name": f, "data": base64.StdEncoding.EncodeToString(raw)})
	}
	if pics != nil {
		body["pictures"] = pics
	}
	// The commit it proved: the folder it runs in, unless said.
	if body["commit"] == nil {
		if sha := gitLine("rev-parse", "HEAD"); sha != "" {
			body["commit"] = sha
		}
	}
	if body["branch"] == nil {
		if b := gitLine("rev-parse", "--abbrev-ref", "HEAD"); b != "" && b != "HEAD" {
			body["branch"] = b
		}
	}
	if os.Getenv("RAVENRY_PANE") == "" {
		return errors.New("ravenry proof runs inside the checker's own Ravenry pane")
	}
	var r struct {
		ID      string `json:"id"`
		Check   string `json:"check"`
		N       int    `json:"n"`
		Verdict string `json:"verdict"`
		Reason  string `json:"reason"`
		Work    string `json:"work"`
	}
	if err := hubCall("POST", "/api/works/proof", body, &r); err != nil {
		return err
	}
	if a.g.json {
		return printJSON(r)
	}
	fmt.Printf("%s: check %d \"%s\" of \"%s\" is %s. On the person's Desk beside the worker's lines.\n", r.ID, r.N, r.Check, r.Work, r.Verdict)
	if r.Verdict == "failed" && verdict == "proven" {
		fmt.Println("Taken as failed: " + r.Reason)
	}
	return nil
}

// One line git prints in this folder, or "" outside a repository.
func gitLine(args ...string) string {
	out, err := exec.Command("git", args...).Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}
