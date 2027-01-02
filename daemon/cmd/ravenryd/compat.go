package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strings"

	"ravenryd/internal/client"
	"ravenryd/internal/paths"
	"ravenryd/internal/proto"
	"ravenryd/internal/server"
)

// Version skew (PROTOCOL.md section 10). A session's pane lives in the
// daemon that started it, and that daemon keeps running across updates, so
// this CLI may send a request to a ravenryd many versions older than
// itself. Every ravenryd refuses a request field it does not know
// (bad_request, `json: unknown field "x"`), which would fail the whole
// card. So:
//
//   - before a request goes to an older daemon, each field below that the
//     daemon is too old for is carried in something it takes (a safe
//     equivalent) or left out with a line on stderr;
//   - a refusal of a field nobody listed here is tried again without that
//     field (at most once per field), and said on stderr.
//
// A daemon at least as new as this CLI takes everything it sends.

// laterField is a request field this CLI sends, or a behaviour it relies
// on (field ""), that came after the oldest ravenryd still likely to hold a
// session (0.1.10). Each new request field the CLI sends gets a row here.
type laterField struct {
	method string
	field  string
	// since is the first ravenryd version that takes it.
	since string
	// degrade carries the field's meaning in what an older daemon takes,
	// removes the field from p, and says what it did ("" says nothing).
	degrade func(p map[string]any, daemon string) string
}

var laterFields = []laterField{
	{"checkpoint.new", "about", "0.1.172", aboutInTitle},
	// "because" before "recommended": its line names the recommended letter.
	{"checkpoint.new", "because", "0.1.120", becauseInTitle},
	{"checkpoint.new", "recommended", "0.1.120", recommendedInLabel},
	// Every card draws a box for the person's own words; before 0.1.120 a
	// ravenryd took words on an ask only with free_text.
	{"checkpoint.new", "", "0.1.120", wordsOnAsk},
}

// daemonBefore: a daemon of version daemon is older than since, and than
// this CLI. A version that says nothing (none, or a build from source,
// 0.0.0-dev) is not said to be older: a refusal is still tried again
// without the field.
func daemonBefore(daemon, since string) bool {
	if daemon == "" || devBuild(daemon) {
		return false
	}
	if !devBuild(version) && paths.CompareVersions(daemon, version) >= 0 {
		return false
	}
	return paths.CompareVersions(daemon, since) < 0
}

func devBuild(v string) bool { return strings.HasPrefix(strings.TrimPrefix(v, "v"), "0.0.0") }

// fitFor changes p, before it goes to a daemon of version daemon, to what
// that daemon takes, and gives the lines to say on stderr.
func fitFor(method string, p map[string]any, daemon string) []string {
	var notes []string
	for _, f := range laterFields {
		if f.method != method || !daemonBefore(daemon, f.since) {
			continue
		}
		if f.field != "" {
			if _, ok := p[f.field]; !ok {
				continue
			}
		}
		if n := f.degrade(p, daemon); n != "" {
			notes = append(notes, n)
		}
	}
	return notes
}

var unknownFieldRe = regexp.MustCompile(`unknown field "([^"]+)"`)

// unknownField is the field a daemon refused as unknown, or "".
func unknownField(err error) string {
	var ce *client.Error
	if !errors.As(err, &ce) || ce.Code != proto.CodeBadRequest {
		return ""
	}
	if m := unknownFieldRe.FindStringSubmatch(ce.Message); m != nil {
		return m[1]
	}
	return ""
}

// callFitted calls method with p fitted to the connection's daemon; a
// refusal of an unknown field is tried again without it. It gives the
// lines to say on stderr (the caller says them once the call is made).
func callFitted(ctx context.Context, c *client.Client, method string, p map[string]any, out any) ([]string, error) {
	daemon := c.Hello.Daemon.Version
	notes := fitFor(method, p, daemon)
	tried := map[string]bool{}
	for {
		err := c.Call(ctx, method, p, out)
		f := unknownField(err)
		if f == "" || tried[f] {
			return notes, err
		}
		tried[f] = true
		n, ok := dropField(method, f, p, daemon)
		if !ok {
			return notes, err
		}
		notes = append(notes, n)
	}
}

// dropField takes a refused field out of p: carried another way when it
// has a row in laterFields, else left out, wherever it is in p.
func dropField(method, field string, p map[string]any, daemon string) (string, bool) {
	for _, f := range laterFields {
		if f.method == method && f.field == field {
			if _, ok := p[field]; ok {
				return f.degrade(p, daemon), true
			}
		}
	}
	if !removeKey(p, field) {
		return "", false
	}
	return fmt.Sprintf("%s did not take %q: sent without it", daemonName(daemon), field), true
}

// removeKey deletes key from p and from every object nested in it.
func removeKey(v any, key string) bool {
	found := false
	switch x := v.(type) {
	case map[string]any:
		if _, ok := x[key]; ok {
			delete(x, key)
			found = true
		}
		for _, e := range x {
			found = removeKey(e, key) || found
		}
	case []map[string]any:
		for _, e := range x {
			found = removeKey(e, key) || found
		}
	case []any:
		for _, e := range x {
			found = removeKey(e, key) || found
		}
	}
	return found
}

// daemonName names the daemon that runs the pane, in a note.
func daemonName(daemon string) string {
	if daemon == "" {
		return "the pane's ravenryd"
	}
	return "ravenryd " + daemon + " (the pane's)"
}

func sayNotes(notes []string) {
	for _, n := range notes {
		fmt.Fprintln(os.Stderr, n)
	}
}

// ------------------------------------------------------------ the mark

// Limits every ravenryd keeps: an ask's option, a pick's label, a title.
const (
	maxOptionBytes = 100
	maxLabelBytes  = 64
	maxTitleBytes  = 1000
)

func letter(k int) string { return string(rune('A' + k)) }

// markLabel gives label with the words a ravenryd and the hub read as the
// mark ("(recommended)", else the shorter "(my pick)"), within max bytes.
func markLabel(label string, max int) (string, bool) {
	if _, ok := server.CutMark(label); ok {
		return label, true
	}
	for _, w := range []string{" (recommended)", " (my pick)"} {
		if len(label)+len(w) <= max {
			return label + w, true
		}
	}
	return label, false
}

// recommendedInLabel: before 0.1.120 a ravenryd has no recommended field,
// but the hub reads a label ending in "(recommended)" as the mark and cuts
// the words, so the card shows the same blue letter.
func recommendedInLabel(p map[string]any, daemon string) string {
	k, ok := p["recommended"].(int)
	delete(p, "recommended")
	if !ok {
		return ""
	}
	marked := false
	switch p["kind"] {
	case "ask":
		if opts, _ := p["options"].([]string); k >= 0 && k < len(opts) {
			opts[k], marked = markLabel(opts[k], maxOptionBytes)
		}
	case "pick":
		if vs, _ := p["variants"].([]map[string]any); k >= 0 && k < len(vs) {
			l, _ := vs[k]["label"].(string)
			if l, marked = markLabel(l, maxLabelBytes); marked {
				vs[k]["label"] = l
			}
		}
	}
	if marked {
		return fmt.Sprintf("%s is older than --recommended: %s is marked by its label instead", daemonName(daemon), letter(k))
	}
	// No room in the label: said under the question.
	if addTitleLine(p, "Recommended: "+letter(k)+".") {
		return fmt.Sprintf("%s is older than --recommended: %s is named under the question instead", daemonName(daemon), letter(k))
	}
	return fmt.Sprintf("%s is older than --recommended: sent without the mark", daemonName(daemon))
}

// becauseInTitle: before 0.1.120 a ravenryd has no because field; the
// title's lines after the first are what the card shows under the
// question, so why goes there.
func becauseInTitle(p map[string]any, daemon string) string {
	because, _ := p["because"].(string)
	delete(p, "because")
	if because == "" {
		return ""
	}
	line := because
	if k, ok := p["recommended"].(int); ok {
		line = "Why " + letter(k) + ": " + because
	}
	if addTitleLine(p, line) {
		return fmt.Sprintf("%s is older than --because: why is under the question instead", daemonName(daemon))
	}
	return fmt.Sprintf("%s is older than --because, and the title has no room for it: sent without why", daemonName(daemon))
}

// aboutInTitle: before 0.1.172 a ravenryd has no about field; what each
// option means goes under the question, one line each, by its letter.
func aboutInTitle(p map[string]any, daemon string) string {
	about, _ := p["about"].([]string)
	delete(p, "about")
	all := true
	for i, t := range about {
		if t != "" && !addTitleLine(p, letter(i)+": "+t) {
			all = false
		}
	}
	if !all {
		return fmt.Sprintf("%s is older than --about, and the title has no room for all of it", daemonName(daemon))
	}
	return fmt.Sprintf("%s is older than --about: what the options mean is under the question instead", daemonName(daemon))
}

// addTitleLine puts a line under the title's question, if it fits.
func addTitleLine(p map[string]any, line string) bool {
	t, _ := p["title"].(string)
	if t == "" || len(t)+1+len(line) > maxTitleBytes {
		return false
	}
	p["title"] = t + "\n" + line
	return true
}

// wordsOnAsk: since 0.1.120 an ask takes the person's own words whatever
// it was asked with (every card draws a box for them); an older ravenryd
// takes them only with free_text, so an ask with options says it.
func wordsOnAsk(p map[string]any, _ string) string {
	if p["kind"] == "ask" && p["options"] != nil {
		p["free_text"] = true
	}
	return ""
}

// cutMark is a label as the agent gave it: the mark's words an older
// ravenryd keeps in it cut (a newer one cuts them itself).
func cutMark(label string) string {
	c, _ := server.CutMark(label)
	return c
}

// matchOption is the index of the option v names, by its words with or
// without the mark's, or -1.
func matchOption(options []string, v string) int {
	for i, o := range options {
		if o == v {
			return i
		}
	}
	cv := cutMark(v)
	for i, o := range options {
		if cutMark(o) == cv {
			return i
		}
	}
	return -1
}

// knowsMethod: the daemon lists method in hello.
func knowsMethod(c *client.Client, method string) bool {
	for _, m := range c.Hello.Methods {
		if m == method {
			return true
		}
	}
	return false
}

// olderThan words a command a daemon is too old for (since: the first
// version that has it).
func olderThan(c *client.Client, what, since string) error {
	return fmt.Errorf("%s has no %s (it came in ravenryd %s): in the Ravenry app, Move here on its session moves it onto ravenryd %s", daemonName(c.Hello.Daemon.Version), what, since, version)
}

// kittyKeyboard: a daemon from 0.1.12 encodes keys in the Kitty keyboard
// protocol for a program that asks; an older one refuses the field.
func kittyKeyboard(c *client.Client) bool {
	if daemonBefore(c.Hello.Daemon.Version, "0.1.12") {
		fmt.Fprintf(os.Stderr, "%s predates the extended key encodings: keys go in the classic ones\n", daemonName(c.Hello.Daemon.Version))
		return false
	}
	return true
}
