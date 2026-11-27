package main

// ravenry checks: a session drafts its own done-when when the person asks
// it to from the Desk (Give it a done-when types one line into the session,
// hub/server/checkdrafts.mjs). Its outcome and checks go to the hub, which
// takes them only from the pane of the session that was asked (the caller's
// pane as `ravenryd peer` judges it, never one the request names). The
// person edits them and sets them; nothing is frozen here.

import (
	"errors"
	"fmt"
	"os"
	"strings"
)

func cmdChecks(in []string) error {
	a, err := parse(in, specOf("checks"))
	if err != nil {
		return err
	}
	usage := errors.New(`usage: ravenry checks --outcome "THE OUTCOME, ONE SENTENCE" "CHECK 1" "CHECK 2" ...`)
	outcome := strings.TrimSpace(a.values["outcome"])
	var checks []string
	for _, c := range a.pos {
		if c = strings.TrimSpace(c); c != "" {
			checks = append(checks, c)
		}
	}
	if outcome == "" || len(checks) == 0 {
		return usage
	}
	if len(checks) > 12 {
		return errors.New("12 checks at most; 3 to 6 is the aim")
	}
	if os.Getenv("RAVENRY_PANE") == "" {
		return errors.New("ravenry checks runs inside the session the person asked, in its own Ravenry pane")
	}
	var r struct {
		Checks int `json:"checks"`
	}
	if err := hubCall("POST", "/api/desk/checks", map[string]any{"outcome": outcome, "checks": checks}, &r); err != nil {
		return err
	}
	if a.g.json {
		return printJSON(r)
	}
	n := "checks"
	if r.Checks == 1 {
		n = "check"
	}
	fmt.Printf("Sent: the outcome and %d %s are on the person's Desk. They edit and set them; wait for their word before you work on them.\n", r.Checks, n)
	return nil
}
