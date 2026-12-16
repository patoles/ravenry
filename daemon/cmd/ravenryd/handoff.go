package main

// ravenry handoff: a session asks for its own fresh session, when it needs
// one (tools or MCP servers that load only when a session starts, a setting
// that applies at start, a clean context), instead of asking the person to
// start one by hand. It does what Hand off now does for that session
// (hub/docs/HANDOFF.md, A session asks for its own fresh session): with its
// hand-off already written since the person's last prompt, the fresh session
// starts once this turn ends; not written yet, the hub says to write it now,
// with the hook's own words, and the stop at the end of the turn asks for it
// if it is still missing. The hub takes it only from a session's own pane
// (the caller's pane as `ravenryd peer` judges it, never one the request
// names): hub/server/index.mjs deskHandoff, server/handoffnow.mjs selfRequest.

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"unicode/utf8"
)

// The most a --why says, in bytes (the hub keeps no more).
const handoffWhyMax = 200

func cmdHandoff(in []string) error {
	a, err := parse(in, specOf("handoff"))
	if err != nil {
		return err
	}
	if len(a.pos) != 0 {
		return errors.New(`usage: ravenry handoff [--why "WHY A FRESH SESSION"]`)
	}
	why := strings.Join(strings.Fields(a.values["why"]), " ")
	if len(why) > handoffWhyMax {
		return fmt.Errorf("--why takes %d bytes at most: say in one line why a fresh session is needed", handoffWhyMax)
	}
	if !utf8.ValidString(why) {
		return errors.New("--why is not valid UTF-8")
	}
	if os.Getenv("RAVENRY_PANE") == "" {
		return errors.New("ravenry handoff runs inside your session, in its own Ravenry pane")
	}
	body := map[string]any{}
	if why != "" {
		body["why"] = why
	}
	var r struct {
		OK      bool   `json:"ok"`
		State   string `json:"state"`
		Written bool   `json:"written"`
		Say     string `json:"say"`
		Ask     string `json:"ask,omitempty"`
		File    string `json:"file,omitempty"`
	}
	if err := hubCall("POST", "/api/desk/handoff", body, &r); err != nil {
		return err
	}
	if a.g.json {
		return printJSON(r)
	}
	fmt.Println(r.Say)
	if r.Ask != "" {
		fmt.Println()
		fmt.Println(r.Ask)
	}
	return nil
}
