package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"text/tabwriter"
	"time"

	"ravenryd/internal/client"
	"ravenryd/internal/pane"
	"ravenryd/internal/paths"
	"ravenryd/internal/proto"
	"ravenryd/internal/server"
)

// Checkpoints: an agent waits for a person (PROTOCOL.md section 4,
// Checkpoints). ask, approve and secret open one in the daemon of the pane
// they run in and, unless --no-wait, wait for it to close, then exit:
//
//	0    answered (approve, and a secret with a command: the command's own status)
//	124  nobody answered in time
//	123  the person answered in the terminal instead: Ravenry withdrew it
//	     when they wrote to the agent's session (read their message there)
//	125  a person declined, or it was cancelled
//	1    anything else (the command did not start, no daemon)

const (
	exitAnsweredInTerminal = 123
	exitTimeout            = 124
	exitDeclined           = 125
)

var safeWord = regexp.MustCompile(`^[A-Za-z0-9_@%+=:,./-]+$`)

// shellJoin quotes arguments into the one line a shell runs as them.
func shellJoin(argv []string) string {
	out := make([]string, len(argv))
	for i, a := range argv {
		if safeWord.MatchString(a) {
			out[i] = a
		} else {
			out[i] = "'" + strings.ReplaceAll(a, "'", `'\''`) + "'"
		}
	}
	return strings.Join(out, " ")
}

// checkpointParams are the fields every kind shares.
func checkpointParams(a *args, kind, title string) (map[string]any, error) {
	if title == "" {
		return nil, fmt.Errorf("give the title as one argument, quoted")
	}
	p := map[string]any{"kind": kind, "title": title}
	if id := os.Getenv("RAVENRY_PANE"); id != "" {
		p["pane"] = id
	}
	if v := a.values["timeout"]; v != "" {
		d, err := duration(v)
		if err != nil {
			return nil, err
		}
		p["timeout_ms"] = d.Milliseconds()
	}
	if v := a.values["cwd"]; v != "" {
		p["cwd"] = absDir(v)
	}
	return p, nil
}

func absDir(v string) string {
	if strings.HasPrefix(v, "/") {
		return v
	}
	wd, _ := os.Getwd()
	return wd + "/" + v
}

// openCheckpoint opens it in the daemon of this pane (or the newest),
// then waits for it unless --no-wait.
// notes: lines for the agent, on stderr once the card is made.
func openCheckpoint(a *args, params map[string]any, notes ...string) error {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	cctx, ccancel := callCtx(15 * time.Second)
	defer ccancel()
	c, err := connectNewest(cctx, a.g)
	if err != nil {
		return err
	}
	defer c.Close()
	var r proto.CheckpointResult
	// A session's daemon may be older than this CLI: what it does not take
	// is carried another way, and said (compat.go).
	fitted, err := callFitted(cctx, c, "checkpoint.new", params, &r)
	if err != nil {
		return olderDaemonVideo(err, params, c.Hello.Daemon.Version, version)
	}
	sayNotes(fitted)
	sayNotes(notes)
	if a.bools["no-wait"] {
		if a.g.json {
			return printJSON(r)
		}
		fmt.Println(r.Checkpoint.ID)
		return nil
	}
	fmt.Fprintf(os.Stderr, "waiting for a person to answer %s (in the Ravenry app or on the phone)...\n", r.Checkpoint.ID)
	return waitCheckpoint(ctx, c, a, r.Checkpoint.ID, nil)
}

// olderDaemonVideo words a refusal of a pick's video by a ravenryd from
// before videos (before 0.1.58; its refusal names pictures and pages only):
// the session runs on an older Ravenry, and Move here in the app moves it
// onto this one. Any other error is returned as it is.
func olderDaemonVideo(err error, params map[string]any, daemon, mine string) error {
	// Its refusal names pictures and pages only: it is a ravenryd from before videos.
	if err == nil || params["kind"] != "pick" || !strings.Contains(err.Error(), "or a page (.html)") || strings.Contains(err.Error(), "video") {
		return err
	}
	if daemon == "" {
		daemon = "an older version"
	}
	vs, _ := params["variants"].([]map[string]any)
	for _, v := range vs {
		p, _ := v["path"].(string)
		switch strings.ToLower(filepath.Ext(p)) {
		case ".mp4", ".m4v", ".mov", ".webm":
			return fmt.Errorf("this session runs on an older Ravenry (ravenryd %s), which cannot show a video (%s); in the Ravenry app, open this session and use Move here to move it onto ravenryd %s, then run ravenry pick again", daemon, filepath.Base(p), mine)
		}
	}
	return err
}

// waitCheckpoint waits until it closes (or timeout passes) and exits as
// the table above says.
func waitCheckpoint(ctx context.Context, c *client.Client, a *args, id string, timeout *time.Duration) error {
	params := map[string]any{"checkpoint": id}
	if timeout != nil {
		params["timeout_ms"] = timeout.Milliseconds()
	}
	var r proto.CheckpointResult
	if err := c.Call(ctx, "checkpoint.wait", params, &r); err != nil {
		return err
	}
	cp := r.Checkpoint
	if a.g.json {
		if err := printJSON(r); err != nil {
			return err
		}
	}
	say := func(format string, v ...any) {
		if !a.g.json {
			fmt.Fprintf(os.Stderr, format+"\n", v...)
		}
	}
	switch cp.State {
	case "open", "running":
		say("%s is still %s", id, cp.State)
		return exitCode(exitTimeout)
	case "expired":
		say("nobody answered %s before it expired", id)
		return exitCode(exitTimeout)
	case "declined":
		if cp.Answer != nil && cp.Answer.Reason != "" {
			say("a person declined %s: %s", id, cp.Answer.Reason)
		} else {
			say("a person declined %s", id)
		}
		return exitCode(exitDeclined)
	case "cancelled":
		if cp.AnsweredIn == "terminal" {
			say("the person answered you in the terminal instead, so %s was withdrawn: read their message in this session and go on from it", id)
			return exitCode(exitAnsweredInTerminal)
		}
		say("%s was cancelled%s", id, map[bool]string{true: ": " + cp.Reason, false: ""}[cp.Reason != ""])
		return exitCode(exitDeclined)
	}
	ans := cp.Answer
	if ans != nil && ans.Command != "" {
		// The person changed the command before it ran: what ran is theirs.
		say("a person edited the command before approving it; it ran as:\n%s", ans.Command)
	}
	if cp.Run != nil || cp.Command != "" {
		if cp.Run == nil || cp.Run.Exit == nil {
			say("%s", firstOf(cp.Reason, "the command did not run"))
			return exitCode(1)
		}
		if !a.g.json {
			fmt.Print(cp.Run.Output)
			if cp.Run.Output != "" && !strings.HasSuffix(cp.Run.Output, "\n") {
				fmt.Println()
			}
		}
		code := cp.Run.Exit.Code
		if code < 0 {
			code = 128 + 9
		}
		if code != 0 {
			return exitCode(code)
		}
		return nil
	}
	if !a.g.json && ans != nil {
		switch {
		case ans.Pick != nil:
			// An older ravenryd keeps the mark's words in the label.
			fmt.Println(cutMark(ans.Pick.Label))
			if r := ans.Pick.Region; r != nil {
				if r.T != nil {
					fmt.Printf("region %.4f %.4f %.4f %.4f at %.2f\n", r.X, r.Y, r.W, r.H, *r.T)
				} else {
					fmt.Printf("region %.4f %.4f %.4f %.4f\n", r.X, r.Y, r.W, r.H)
				}
			}
			if ans.Pick.Note != "" {
				fmt.Println("note " + ans.Pick.Note)
			}
		case ans.Text != nil:
			fmt.Println(*ans.Text)
		case ans.Option != "":
			fmt.Println(cutMark(ans.Option))
		}
	}
	return nil
}

func firstOf(a ...string) string {
	for _, s := range a {
		if s != "" {
			return s
		}
	}
	return ""
}

func oneTitle(a *args, cmd string) (string, error) {
	n := len(a.pos)
	if a.dash >= 0 {
		n = a.dash
	}
	if n != 1 {
		return "", fmt.Errorf("usage: ravenry %s TITLE ..., with the title as one argument, quoted", cmd)
	}
	return a.pos[0], nil
}

func cmdAsk(in []string) error {
	a, err := parse(in, specOf("ask"))
	if err != nil {
		return err
	}
	title, err := oneTitle(a, "ask")
	if err != nil {
		return err
	}
	p, err := checkpointParams(a, "ask", title)
	if err != nil {
		return err
	}
	opts := a.lists["option"]
	if len(opts) == 0 && !a.bools["text"] {
		opts = []string{"Done"}
	}
	if len(opts) > 0 {
		p["options"] = opts
	}
	if err := aboutParams(a, p, opts); err != nil {
		return err
	}
	if a.bools["text"] {
		p["free_text"] = true
	}
	if err := recommendParams(a, p, opts, false); err != nil {
		return err
	}
	return openCheckpoint(a, p)
}

// aboutParams puts each --about LETTER=TEXT (what that option means) into
// the ask's params, one line per option in their order.
func aboutParams(a *args, p map[string]any, opts []string) error {
	in := a.lists["about"]
	if len(in) == 0 {
		return nil
	}
	about := make([]string, len(opts))
	for _, v := range in {
		k, text, ok := strings.Cut(v, "=")
		i := -1
		if ok {
			i = recommendedIndex(strings.TrimSpace(k), opts, false)
		}
		if i < 0 {
			return fmt.Errorf("--about %q: an option's letter (A is the first --option), then = and one short line, as --about A=\"Most sun\"", v)
		}
		about[i] = strings.TrimSpace(text)
	}
	p["about"] = about
	return nil
}

// recommendParams puts --recommended (as an index into labels) and
// --because into a checkpoint's params. On an ask it names an option by its
// letter (A, B...), its number or its text; on a pick (byLabel) a variant
// by its label first. A label ending in "(recommended)" or "(my pick)" is
// the daemon's to read (it cuts the words and keeps the mark).
func recommendParams(a *args, p map[string]any, labels []string, byLabel bool) error {
	rec, because := strings.TrimSpace(a.values["recommended"]), strings.TrimSpace(a.values["because"])
	if rec == "" {
		if because != "" {
			return errors.New("--because says why the option you recommend is: give --recommended with it")
		}
		return nil
	}
	k := recommendedIndex(rec, labels, byLabel)
	if k < 0 {
		what := "an option's letter (A is the first --option), number or text"
		if byLabel {
			what = "a --variant's label"
		}
		return fmt.Errorf("--recommended %q: %s", rec, what)
	}
	p["recommended"] = k
	if because != "" {
		p["because"] = because
	}
	return nil
}

func recommendedIndex(rec string, labels []string, byLabel bool) int {
	cut := func(s string) string { c, _ := server.CutMark(s); return c }
	exact := func() int {
		for i, l := range labels {
			if l == rec || cut(l) == rec {
				return i
			}
		}
		for i, l := range labels {
			if strings.EqualFold(cut(l), rec) {
				return i
			}
		}
		return -1
	}
	if byLabel {
		if k := exact(); k >= 0 {
			return k
		}
	}
	if len(rec) == 1 {
		c := rec[0] | 0x20
		if c >= 'a' && int(c-'a') < len(labels) {
			return int(c - 'a')
		}
	}
	if n, err := strconv.Atoi(rec); err == nil && n >= 1 && n <= len(labels) {
		return n - 1
	}
	return exact()
}

func cmdApprove(in []string) error {
	a, err := parse(in, specOf("approve"))
	if err != nil {
		return err
	}
	var command string
	switch {
	case a.dash == 0 && len(a.pos) > 0:
		command = shellJoin(a.pos)
	case a.dash < 0 && len(a.pos) == 1:
		command = a.pos[0]
	default:
		return fmt.Errorf("usage: ravenry approve 'COMMAND LINE' [--why TEXT], or ravenry approve [--why TEXT] -- PROGRAM ARGS...")
	}
	p, err := checkpointParams(a, "approve", "Run "+clipString(strings.Join(strings.Fields(command), " "), 200))
	if err != nil {
		return err
	}
	p["command"] = command
	if v := a.values["why"]; v != "" {
		p["why"] = v
	}
	if v := a.values["warn"]; v != "" {
		p["warning"] = v
	}
	return openCheckpoint(a, p)
}

func cmdSecret(in []string) error {
	a, err := parse(in, specOf("secret"))
	if err != nil {
		return err
	}
	title, err := oneTitle(a, "secret")
	if err != nil {
		return err
	}
	p, err := checkpointParams(a, "secret", title)
	if err != nil {
		return err
	}
	var argv []string
	if a.dash >= 0 {
		argv = a.pos[a.dash:]
	}
	target := map[string]any{}
	switch {
	case a.values["pane"] != "":
		if len(argv) > 0 || a.values["env"] != "" || a.values["cwd"] != "" {
			return fmt.Errorf("--pane types it into a running pane: give no command, --env or --cwd with it")
		}
		target["to"], target["pane"] = "input", a.values["pane"]
	case len(argv) > 0 && a.values["env"] != "":
		target["to"], target["env"] = "env", a.values["env"]
		p["command"] = shellJoin(argv)
	case len(argv) > 0:
		target["to"] = "run"
		p["command"] = shellJoin(argv)
	default:
		return fmt.Errorf("usage: ravenry secret TITLE --pane PANE, or ravenry secret TITLE [--env NAME] -- PROGRAM ARGS...")
	}
	if a.bools["no-enter"] {
		if target["to"] == "env" {
			return fmt.Errorf("--no-enter is for a secret that is typed, not one in --env")
		}
		target["enter"] = false
	}
	p["secret"] = target
	return openCheckpoint(a, p)
}

func cmdCheckpoints(in []string) error {
	a, err := parse(in, specOf("checkpoints"))
	if err != nil {
		return err
	}
	ctx, cancel := callCtx(10 * time.Second)
	defer cancel()
	type row struct {
		proto.Checkpoint
		Daemon string `json:"daemon"`
	}
	rows := []row{}
	for _, s := range daemonSockets(a.g) {
		c, err := dial(ctx, s)
		if err != nil {
			continue
		}
		var l proto.CheckpointListResult
		if c.Call(ctx, "checkpoint.list", map[string]any{"all": a.bools["all"]}, &l) == nil {
			for _, cp := range l.Checkpoints {
				rows = append(rows, row{Checkpoint: cp, Daemon: c.Hello.Daemon.Version})
			}
		}
		c.Close()
	}
	if a.g.json {
		return printJSON(rows)
	}
	w := tabwriter.NewWriter(os.Stdout, 0, 4, 2, ' ', 0)
	fmt.Fprintln(w, "ID\tKIND\tSTATE\tPANE\tEXPIRES\tTITLE")
	for _, r := range rows {
		pane := r.Pane
		if pane == "" {
			pane = "-"
		}
		fmt.Fprintf(w, "%s\t%s\t%s\t%s\t%s\t%s\n", r.ID, r.Kind, r.State, pane, r.ExpiresAt, strings.Join(strings.Fields(r.Title), " "))
	}
	return w.Flush()
}

// connectForCheckpoint finds the daemon that holds a checkpoint.
func connectForCheckpoint(ctx context.Context, g global, id string) (*client.Client, error) {
	for _, s := range daemonSockets(g) {
		c, err := dial(ctx, s)
		if err != nil {
			continue
		}
		var l proto.CheckpointListResult
		if c.Call(ctx, "checkpoint.list", map[string]any{"all": true}, &l) == nil {
			for _, cp := range l.Checkpoints {
				if cp.ID == id {
					return c, nil
				}
			}
		}
		c.Close()
	}
	return nil, fmt.Errorf("no running daemon has checkpoint %s", id)
}

func cmdCheckpoint(in []string) error {
	a, err := parse(in, specOf("checkpoint"))
	if err != nil {
		return err
	}
	if len(a.pos) != 1 {
		return fmt.Errorf("usage: ravenry checkpoint ID [--wait [--timeout T]] [--cancel [--reason TEXT]] [--answer TEXT | --approve [--command TEXT] | --decline [--reason TEXT]]")
	}
	id := a.pos[0]
	answering := a.values["answer"] != "" || a.bools["approve"] || a.bools["decline"]
	if answering {
		// Said here before anything else, so an agent reads it plainly.
		sc := pane.Scope{}
		if s := pinned(a.g); s != "" {
			sc.Dir = filepath.Dir(s)
		} else {
			sc.Dir, _ = paths.RuntimeDirFor(os.Getenv)
		}
		if o := pane.OriginOf(os.Getpid(), sc); o.Pane {
			return errPersonOnly(id)
		}
	}
	cctx, ccancel := callCtx(10 * time.Second)
	defer ccancel()
	c, err := connectForCheckpoint(cctx, a.g, id)
	if err != nil {
		return err
	}
	defer c.Close()
	switch {
	case answering:
		return answerCheckpoint(cctx, c, a, id)
	case a.bools["cancel"]:
		params := map[string]any{"checkpoint": id}
		if v := a.values["reason"]; v != "" {
			params["reason"] = v
		}
		var r proto.CheckpointResult
		if err := c.Call(cctx, "checkpoint.cancel", params, &r); err != nil {
			return err
		}
		if a.g.json {
			return printJSON(r)
		}
		return nil
	case a.bools["wait"]:
		var t *time.Duration
		if v := a.values["timeout"]; v != "" {
			d, err := duration(v)
			if err != nil {
				return err
			}
			t = &d
		}
		return waitCheckpoint(context.Background(), c, a, id, t)
	}
	var l proto.CheckpointListResult
	if err := c.Call(cctx, "checkpoint.list", map[string]any{"all": true}, &l); err != nil {
		return err
	}
	for _, cp := range l.Checkpoints {
		if cp.ID == id {
			return printJSON(cp)
		}
	}
	return fmt.Errorf("no checkpoint %s", id)
}

// errPersonOnly is what an agent reads when it tries to answer.
func errPersonOnly(id string) error {
	return fmt.Errorf("only a person can answer %s, in the Ravenry app or on the phone; a program inside a pane cannot answer it", id)
}

// answerCheckpoint is a person's answer from a terminal: --answer for an
// ask, --approve, or --decline. A secret is never typed on a command line,
// where the shell's history would keep it.
func answerCheckpoint(ctx context.Context, c *client.Client, a *args, id string) error {
	n := 0
	for _, set := range []bool{a.values["answer"] != "", a.bools["approve"], a.bools["decline"]} {
		if set {
			n++
		}
	}
	if n != 1 {
		return errors.New("answer with exactly one of --answer, --approve and --decline")
	}
	var l proto.CheckpointListResult
	if err := c.Call(ctx, "checkpoint.list", map[string]any{"all": true}, &l); err != nil {
		return err
	}
	i := slices.IndexFunc(l.Checkpoints, func(cp proto.Checkpoint) bool { return cp.ID == id })
	if i < 0 {
		return fmt.Errorf("no checkpoint %s", id)
	}
	cp := l.Checkpoints[i]
	if a.values["command"] != "" && !a.bools["approve"] {
		return errors.New("--command goes with --approve: the command as you edited it")
	}
	if a.values["reason"] != "" && !a.bools["decline"] {
		return errors.New("--reason goes with --decline (or --cancel)")
	}
	params := map[string]any{"checkpoint": id, "by": "terminal"}
	switch v := a.values["answer"]; {
	case a.bools["decline"]:
		params["decline"] = true
		if r := a.values["reason"]; r != "" {
			params["reason"] = r
		}
	case a.bools["approve"]:
		if cp.Kind != "approve" && cp.Kind != "drive" {
			return fmt.Errorf("%s is a %s, not an approve: answer it with --answer or --decline", id, cp.Kind)
		}
		params["approve"] = true
		if v := a.values["allow"]; v != "" {
			if cp.Kind != "drive" {
				return errors.New("--allow is for a drive: let an agent type once or for its session")
			}
			params["allow"] = v
		}
		if c := a.values["command"]; c != "" {
			params["command"] = c
		}
	case cp.Kind == "pick":
		return fmt.Errorf("%s is a pick: the person picks in the Ravenry app or on the phone, where they see the variants; --decline declines it", id)
	case cp.Kind == "secret":
		return fmt.Errorf("a secret is typed in the Ravenry app or on the phone, never on a command line (its history would keep it); --decline declines %s", id)
	case cp.Kind != "ask":
		return fmt.Errorf("%s is a %s: answer it with --approve or --decline", id, cp.Kind)
	default:
		if k, err := strconv.Atoi(v); err == nil && k >= 1 && k <= len(cp.Options) {
			params["choice"] = k - 1
		} else if k := matchOption(cp.Options, v); k >= 0 {
			params["choice"] = k
		} else if !cp.FreeText && daemonBefore(c.Hello.Daemon.Version, "0.1.120") {
			// Before 0.1.120 a ravenryd took words only on an ask that asked for them.
			return fmt.Errorf("%q is not one of the options of %s, and %s takes words only where the agent asked for them: %s", v, id, daemonName(c.Hello.Daemon.Version), strings.Join(cp.Options, ", "))
		} else {
			// Any other words are the person's own answer: an ask always takes them.
			params["text"] = v
		}
	}
	var r proto.CheckpointResult
	if err := c.Call(ctx, "checkpoint.answer", params, &r); err != nil {
		var ce *client.Error
		if errors.As(err, &ce) && ce.Code == proto.CodeForbidden {
			return fmt.Errorf("only a person can answer %s, in the Ravenry app or on the phone (the daemon refused this one: %s)", id, ce.Message)
		}
		return err
	}
	if a.g.json {
		return printJSON(r)
	}
	fmt.Println(r.Checkpoint.State)
	return nil
}
