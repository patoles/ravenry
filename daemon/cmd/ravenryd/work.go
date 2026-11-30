package main

// ravenry work start --stream WORK: a piece of work's worker on cards
// (docs/WORKERS.md, phase 3 step 1). The hub starts the person's own
// `claude` in print mode with stream-json in a pane of its own
// (hub/server/workers.mjs); its permission requests come to the Desk and
// the phone as cards, the Desk's Reply reaches it through its stream, and
// Open in terminal on the Desk (or T in its pane) gives the person its real
// terminal on the same session. Only a piece of work with no session running
// starts this way; nothing else changes for any other session.

import (
	"errors"
	"fmt"
	"strings"
)

func cmdWork(in []string) error {
	a, err := parse(in, specOf("work"))
	if err != nil {
		return err
	}
	usage := errors.New(`usage: ravenry work start --stream WORK   (WORK: its id, or words of its title)`)
	if len(a.pos) < 2 || a.pos[0] != "start" {
		return usage
	}
	if !a.bools["stream"] {
		return errors.New("ravenry work start needs --stream for now: it starts the piece of work's worker on cards. Start it in a terminal from the Desk as before")
	}
	work := strings.Join(strings.Fields(strings.Join(a.pos[1:], " ")), " ")
	if work == "" {
		return usage
	}
	var r struct {
		Worker  string `json:"worker"`
		Work    string `json:"work"`
		Title   string `json:"title"`
		Project string `json:"project"`
		Pane    string `json:"pane"`
		Session string `json:"session"`
		Cwd     string `json:"cwd"`
	}
	if err := hubCall("POST", "/api/workers/start", map[string]any{"work": work}, &r); err != nil {
		return err
	}
	if a.g.json {
		return printJSON(r)
	}
	fmt.Printf("%q in %s runs on cards, in pane %s (session %s).\n", r.Title, r.Project, r.Pane, r.Session)
	fmt.Println("Its permission requests come to your Desk and your phone as cards; Reply on the Desk reaches it.")
	fmt.Println("Open in terminal on the Desk, or T in its pane, gives you its own terminal on the same session.")
	return nil
}
