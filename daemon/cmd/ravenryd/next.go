package main

// ravenry next: a session says what the person does next, once the next step
// is theirs (quit the app and open it again, try a build, answer once it is
// done). The hub shows it on the Desk under Needs you next, on that session's
// panel and its Moving line, until the person writes to it again, its turn
// ends on a card, or it is taken back with --clear (hub/server/sessionnext.mjs).
// The hub takes it only from a session's own pane (the caller's pane as
// `ravenryd peer` judges it, never one the request names).

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"unicode/utf8"
)

// The most a next step says, in bytes (the hub keeps no more).
const nextMax = 300

func cmdNext(in []string) error {
	a, err := parse(in, specOf("next"))
	if err != nil {
		return err
	}
	usage := errors.New(`usage: ravenry next "WHAT THE PERSON DOES NEXT"   (or ravenry next --clear)`)
	clear := a.bools["clear"]
	text := strings.Join(strings.Fields(strings.Join(a.pos, " ")), " ")
	if clear == (text != "") {
		return usage
	}
	if len(text) > nextMax {
		return fmt.Errorf("%d bytes at most: say the one step the person takes next", nextMax)
	}
	if !utf8.ValidString(text) {
		return usage
	}
	if os.Getenv("RAVENRY_PANE") == "" {
		return errors.New("ravenry next runs inside your session, in its own Ravenry pane")
	}
	body := map[string]any{"text": text}
	if clear {
		body = map[string]any{"clear": true}
	}
	var r struct {
		Cleared bool `json:"cleared"`
	}
	if err := hubCall("POST", "/api/desk/next", body, &r); err != nil {
		return err
	}
	if a.g.json {
		return printJSON(r)
	}
	if clear {
		fmt.Println("Taken back: nothing waits on the person on their Desk.")
		return nil
	}
	fmt.Println("On the person's Desk under Needs you next, until they write to you or your turn ends on a card.")
	return nil
}
