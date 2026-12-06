package main

// ravenry talk: the lead in the person's Talk (docs/TALK.md,
// hub/server/talk.mjs) marks what comes out of the talk while it answers:
// `note decided|work|open TEXT`. The hub takes a note only with the token of
// the turn running (RAVENRY_TALK_TOKEN, given to that turn's process alone)
// and from the process tree that carries its mark (RAVENRY_PANE=talk-<turn>,
// as `ravenryd peer` judges the caller). `desk` prints the Desk as the lead
// reads it.

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"unicode/utf8"
)

// The most an item says, in bytes (the hub keeps no more).
const talkNoteMax = 600

func cmdTalk(in []string) error {
	a, err := parse(in, specOf("talk"))
	if err != nil {
		return err
	}
	usage := errors.New(`usage: ravenry talk note decided|work|open "WHAT CAME OUT" [--project NAME] [--title TEXT]
       ravenry talk desk`)
	if len(a.pos) == 1 && a.pos[0] == "desk" {
		var r struct {
			Text string `json:"text"`
		}
		if err := hubCall("GET", "/api/talk/desk", nil, &r); err != nil {
			return err
		}
		if a.g.json {
			return printJSON(r)
		}
		fmt.Println(r.Text)
		return nil
	}
	if len(a.pos) < 3 || a.pos[0] != "note" {
		return usage
	}
	kind := a.pos[1]
	if kind != "decided" && kind != "work" && kind != "open" {
		return usage
	}
	text := strings.Join(strings.Fields(strings.Join(a.pos[2:], " ")), " ")
	if text == "" || !utf8.ValidString(text) {
		return usage
	}
	if len(text) > talkNoteMax {
		return fmt.Errorf("%d bytes at most: say it in one or two sentences", talkNoteMax)
	}
	if os.Getenv("RAVENRY_TALK_TOKEN") == "" {
		return errors.New("ravenry talk note runs only as the lead in Talk, while it answers")
	}
	body := map[string]any{"kind": kind, "text": text}
	if p := a.values["project"]; p != "" {
		body["project"] = p
	}
	if t := a.values["title"]; t != "" {
		body["title"] = t
	}
	var r struct {
		Item struct {
			ID   string `json:"id"`
			Kind string `json:"kind"`
			Work *struct {
				ID           string `json:"id"`
				ProjectName  string `json:"projectName"`
				Title        string `json:"title"`
				BriefStarted string `json:"briefStarted"`
			} `json:"work"`
		} `json:"item"`
	}
	if err := hubCall("POST", "/api/talk/note", body, &r); err != nil {
		return err
	}
	if a.g.json {
		return printJSON(r)
	}
	switch kind {
	case "decided":
		fmt.Println("Marked as decided, in Came out of this. The person saves it as a decision if they want it kept for every session.")
	case "work":
		if r.Item.Work != nil {
			fmt.Printf("A piece of work in %s, %q, with no done-when yet. It is not started.\n", r.Item.Work.ProjectName, r.Item.Work.Title)
			// The project had no brief: Ravenry started one to keep it in, and the person is told in one line.
			if r.Item.Work.BriefStarted != "" {
				fmt.Println(r.Item.Work.BriefStarted + " Tell the person in one line.")
			}
		} else {
			fmt.Println("Marked as work.")
		}
	default:
		fmt.Println("Marked as still open, in Came out of this.")
	}
	return nil
}
