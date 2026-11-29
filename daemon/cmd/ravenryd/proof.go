package main

// ravenry proof: the checker of a piece of work records the proof of one of
// its done-when checks (docs/CHECKER.md): pass, fail, or unproven (it could
// not prove it, or only the person can, by hand). And `ravenry proof show
// ID`: the worker a failure was sent back to (step 5) reads that proof whole. One typed record per call,
// bound to the check and to the commit of the folder it runs in. The hub
// takes it only from the pane named that piece of work's checker (the
// caller's pane as `ravenryd peer` judges it, never one the request names),
// never from a pane of the work's own sessions (hub/server/proofs.mjs).

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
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
	usage := errors.New(`usage: ravenry proof pass|fail|unproven --check N --kind picture|flow|test|number|hand --reason "WHAT YOU SAW" [--shot FILE] [--out FILE] [--cmd "..."] [--exit N] [--before P/F --after P/F] [--value N --unit U --limit N] [--ask "..."] [--record FILE]
       ravenry proof show ID [--output]`)
	if len(a.pos) == 2 && a.pos[0] == "show" {
		return proofShow(a.pos[1], a.bools["output"], a.g.json)
	}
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
	// The commit it proved: the one its run checks (RAVENRY_CHECK_COMMIT, in a
	// checker's pane: Codex's commands may start in a folder beside its copy),
	// else the folder it runs in, unless said. The hub sets a run's own commit
	// on its records either way.
	if body["commit"] == nil {
		if sha := os.Getenv("RAVENRY_CHECK_COMMIT"); sha != "" {
			body["commit"] = sha
		} else if sha := gitLine("rev-parse", "HEAD"); sha != "" {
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

// ravenry proof show ID: one proof record whole, as the hub keeps it: the
// check, the verdict and what the checker saw, how it ran (the command, the
// exit, the commit), its evidence (tests before and after, the number, the
// flow's steps), the person's word, and where its output and pictures are
// (`--output` prints the output too). The hub serves it only to a pane of
// that piece of work's own sessions or its checker, or to the person.
func proofShow(id string, withOutput, asJSON bool) error {
	var r struct {
		ID       string         `json:"id"`
		Record   map[string]any `json:"record"`
		Check    string         `json:"check"`
		N        int            `json:"n"`
		Work     string         `json:"work"`
		Project  string         `json:"project"`
		Output   string         `json:"output"`
		Pictures []string       `json:"pictures"`
	}
	if err := hubCall("GET", "/api/works/proof/show?id="+url.QueryEscape(id), nil, &r); err != nil {
		return err
	}
	if asJSON {
		return printJSON(r)
	}
	rec := r.Record
	s := func(k string) string { v, _ := rec[k].(string); return v }
	verdict := s("verdict")
	if p, ok := rec["person"].(map[string]any); ok {
		if v, _ := p["verdict"].(string); v != "" {
			who := "the person says " + map[string]string{"proven": "proven", "failed": "not right"}[v]
			if o, _ := p["override"].(bool); o {
				who = "the person says it is not a real failure"
			}
			verdict += " (" + who + ")"
		}
	}
	fmt.Printf("%s: check %d %q of %q in %s\n", r.ID, r.N, r.Check, r.Work, r.Project)
	fmt.Printf("  %s, %s: %s\n", verdict, s("kind"), s("reason"))
	if m, ok := rec["method"].(map[string]any); ok {
		if c, _ := m["cmd"].(string); c != "" {
			fmt.Printf("  ran: %s\n", c)
		}
	}
	if run, ok := rec["run"].(map[string]any); ok {
		var bits []string
		if e, ok := run["exit"].(float64); ok {
			bits = append(bits, fmt.Sprintf("exit %d", int(e)))
		}
		if sec, ok := run["seconds"].(float64); ok {
			bits = append(bits, fmt.Sprintf("%g s", sec))
		}
		if len(bits) > 0 {
			fmt.Printf("  %s\n", strings.Join(bits, ", "))
		}
	}
	if c := s("commit"); c != "" {
		b := s("branch")
		if b != "" {
			b = " on " + b
		}
		fmt.Printf("  at commit %s%s\n", c, b)
	}
	if t, ok := rec["tests"].(map[string]any); ok {
		for _, k := range []string{"before", "after"} {
			if x, ok := t[k].(map[string]any); ok {
				p, _ := x["passed"].(float64)
				f, _ := x["failed"].(float64)
				fmt.Printf("  tests %s the change: %d passed, %d failed\n", k, int(p), int(f))
			}
		}
	}
	if n, ok := rec["number"].(map[string]any); ok {
		v, _ := n["value"].(float64)
		u, _ := n["unit"].(string)
		line := fmt.Sprintf("  measured %g %s", v, u)
		if l, ok := n["limit"].(float64); ok {
			op, _ := n["op"].(string)
			line += fmt.Sprintf(" against %s %g %s", op, l, u)
		}
		fmt.Println(strings.TrimRight(line, " "))
	}
	if f, ok := rec["flow"].(map[string]any); ok {
		steps, _ := f["steps"].([]any)
		for i, x := range steps {
			st, _ := x.(map[string]any)
			text, _ := st["text"].(string)
			okv, _ := st["ok"].(bool)
			mark := "ok"
			if !okv {
				mark = "FAILED"
			}
			line := fmt.Sprintf("  step %d %s: %s", i+1, mark, text)
			if saw, _ := st["saw"].(string); saw != "" {
				line += " (saw: " + saw + ")"
			}
			fmt.Println(line)
		}
	}
	for _, k := range []string{"reading", "compare", "ask"} {
		if v := s(k); v != "" {
			fmt.Printf("  %s: %s\n", k, v)
		}
	}
	if p, ok := rec["person"].(map[string]any); ok {
		if note, _ := p["note"].(string); note != "" {
			fmt.Printf("  the person's note: %s\n", note)
		}
	}
	for _, f := range r.Pictures {
		fmt.Printf("  picture: %s\n", f)
	}
	if r.Output != "" {
		fmt.Printf("  output: %s\n", r.Output)
		if withOutput {
			raw, err := os.ReadFile(r.Output)
			if err != nil {
				return fmt.Errorf("its output: %v", err)
			}
			fmt.Println()
			os.Stdout.Write(raw)
		}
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
