package main

// ravenry talk: the lead in the person's Talk (docs/TALK.md,
// hub/server/talk.mjs) marks what comes out of the talk while it answers:
// `note decided|work|open TEXT`. The hub takes a note only with the token of
// the turn running (RAVENRY_TALK_TOKEN, given to that turn's process alone)
// and from the process tree that carries its mark (RAVENRY_PANE=talk-<turn>,
// as `ravenryd peer` judges the caller). `note move ITEM --project NAME`
// moves a piece of work noted in the wrong project while nobody started it.
// `desk` prints the Desk as the lead reads it, with the Work items that move.

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"unicode/utf8"
)

// The most an item says, in bytes (the hub keeps no more).
const talkNoteMax = 600

// talkHelp is what `ravenry talk help` (or --help) prints: the lead may run
// only `ravenry talk` and `ravenry decisions`, so this is its manual.
const talkHelp = `ravenry talk: the lead's commands in the person's Talk (only while you answer there).
  ravenry talk note decided "TEXT"
      the person settled something; they save it as a decision themselves
  ravenry talk note work --project NAME [--title TEXT] "TEXT"
      a piece of work in the project the person named, with no done-when yet, not started;
      a project with no brief gets one started by Ravenry
  ravenry talk note work --new-project NAME [--title TEXT] "TEXT"
      a piece of work for a project that does not exist yet, written whole; you never make the
      project: the person sees Make the project with NAME (theirs to change), and their tap
      makes it and records the work there, not started
  ravenry talk note open "TEXT"
      a question left open
  ravenry talk note move ITEM --project NAME
      a piece of work noted in the wrong project goes to NAME, while nobody started it
      (ITEM: its item id, as the note and ravenry talk desk print it, or its title)
  ravenry talk desk
      the pieces of work, the Work items that move, and the projects
A command refused earlier may work now: run it again before saying it cannot be done.
`

func cmdTalk(in []string) error {
	if len(in) > 0 && (in[0] == "help" || in[0] == "--help" || in[0] == "-h") {
		fmt.Print(talkHelp)
		return nil
	}
	a, err := parse(in, specOf("talk"))
	if err != nil {
		return err
	}
	usage := errors.New(`usage: ravenry talk note decided|work|open "WHAT CAME OUT" [--project NAME | --new-project NAME] [--title TEXT]
       ravenry talk note move ITEM --project NAME
       ravenry talk desk
       ravenry talk help`)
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
	if kind == "move" {
		return talkMove(a, usage)
	}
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
	if n := a.values["new-project"]; n != "" {
		if kind != "work" {
			return errors.New("--new-project goes with note work")
		}
		body["newProject"] = n
	}
	var r struct {
		Item struct {
			ID         string `json:"id"`
			Kind       string `json:"kind"`
			NewProject *struct {
				Name string `json:"name"`
			} `json:"newProject"`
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
			fmt.Printf("A piece of work in %s, %q, with no done-when yet. It is not started. Its item: %s.\n", r.Item.Work.ProjectName, r.Item.Work.Title, r.Item.ID)
			// The project had no brief: Ravenry started one to keep it in, and the person is told in one line.
			if r.Item.Work.BriefStarted != "" {
				fmt.Println(r.Item.Work.BriefStarted + " Tell the person in one line.")
			}
		} else if r.Item.NewProject != nil {
			// Written, waiting for the person: the lead says it needs a project of its own, which is theirs to make.
			fmt.Printf("Written, waiting for a project of its own: the person sees Make the project under your reply, named %q (theirs to change). Their tap makes the project with its brief and records this piece of work in it, not started. Tell them it is written and the project is theirs to make. Its item: %s.\n", r.Item.NewProject.Name, r.Item.ID)
		} else {
			fmt.Println("Marked as work.")
		}
	default:
		fmt.Println("Marked as still open, in Came out of this.")
	}
	return nil
}

// talkMove: `ravenry talk note move ITEM --project NAME`.
func talkMove(a *args, usage error) error {
	item := strings.Join(strings.Fields(strings.Join(a.pos[2:], " ")), " ")
	project := a.values["project"]
	if item == "" || project == "" {
		return usage
	}
	if os.Getenv("RAVENRY_TALK_TOKEN") == "" {
		return errors.New("ravenry talk note runs only as the lead in Talk, while it answers")
	}
	var r struct {
		Item struct {
			ID        string `json:"id"`
			MovedFrom string `json:"movedFrom"`
			Work      *struct {
				ProjectName  string `json:"projectName"`
				Title        string `json:"title"`
				BriefStarted string `json:"briefStarted"`
			} `json:"work"`
		} `json:"item"`
	}
	if err := hubCall("POST", "/api/talk/note", map[string]any{"kind": "move", "item": item, "project": project}, &r); err != nil {
		return err
	}
	if a.g.json {
		return printJSON(r)
	}
	if r.Item.Work == nil {
		fmt.Println("Moved.")
		return nil
	}
	fmt.Printf("Moved %q from %s to %s. It is still not started.\n", r.Item.Work.Title, r.Item.MovedFrom, r.Item.Work.ProjectName)
	if r.Item.Work.BriefStarted != "" {
		fmt.Println(r.Item.Work.BriefStarted + " Tell the person in one line.")
	}
	return nil
}
