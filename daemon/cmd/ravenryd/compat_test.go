package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"

	"ravenryd/internal/proto"
	"ravenryd/internal/testenv"
)

// A ravenryd from before the recommended mark (0.1.108): its
// checkpoint.new request as it was, read as strictly as every ravenryd
// reads a request, so a field it does not know is refused.
type oldVariant struct {
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
	Path        string `json:"path,omitempty"`
	Pane        string `json:"pane,omitempty"`
}

type oldCheckpointNew struct {
	proto.Envelope
	Kind      string              `json:"kind"`
	Title     string              `json:"title"`
	Pane      string              `json:"pane,omitempty"`
	Options   []string            `json:"options,omitempty"`
	FreeText  bool                `json:"free_text,omitempty"`
	Command   string              `json:"command,omitempty"`
	Cwd       string              `json:"cwd,omitempty"`
	Why       string              `json:"why,omitempty"`
	Warning   string              `json:"warning,omitempty"`
	Env       map[string]string   `json:"env,omitempty"`
	Secret    *proto.SecretTarget `json:"secret,omitempty"`
	Drive     *proto.DriveRequest `json:"drive,omitempty"`
	Variants  []oldVariant        `json:"variants,omitempty"`
	TimeoutMs *int64              `json:"timeout_ms,omitempty"`
}

// oldDaemon serves the protocol on a unix socket as an older ravenryd
// does, enough for a card: hello, checkpoint.new and checkpoint.wait.
type oldDaemon struct {
	version string
	mu      sync.Mutex
	refused []string          // the messages of the refusals it sent
	made    *oldCheckpointNew // the card it opened
	answer  chan proto.CheckpointAnswer
}

func startOldDaemon(t *testing.T, sock, version string) *oldDaemon {
	t.Helper()
	d := &oldDaemon{version: version, answer: make(chan proto.CheckpointAnswer, 1)}
	l, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ws, err := websocket.Accept(w, r, &websocket.AcceptOptions{Subprotocols: []string{proto.Subprotocol}})
		if err != nil {
			return
		}
		defer ws.CloseNow()
		d.serve(r.Context(), ws)
	})}
	go srv.Serve(l)
	t.Cleanup(func() { srv.Close() })
	return d
}

func (d *oldDaemon) serve(ctx context.Context, ws *websocket.Conn) {
	var wmu sync.Mutex
	write := func(v any) {
		b, _ := json.Marshal(v)
		wmu.Lock()
		defer wmu.Unlock()
		ws.Write(ctx, websocket.MessageText, b)
	}
	reply := func(id uint64, method string, r any) {
		write(proto.Result{V: proto.Version, Type: "result", ID: id, Method: method, Result: r})
	}
	for {
		_, data, err := ws.Read(ctx)
		if err != nil {
			return
		}
		var env proto.Envelope
		json.Unmarshal(data, &env)
		if env.ID == nil {
			continue
		}
		id := *env.ID
		switch env.Type {
		case "hello":
			methods := slices.DeleteFunc(slices.Clone(proto.Methods), func(m string) bool { return strings.HasPrefix(m, "render.") || m == "pane.render" })
			reply(id, "hello", proto.HelloResult{Protocol: proto.Version, Daemon: proto.DaemonInfo{Version: d.version}, Methods: methods})
		case "checkpoint.new":
			var r oldCheckpointNew
			dec := json.NewDecoder(bytes.NewReader(data))
			dec.DisallowUnknownFields()
			if err := dec.Decode(&r); err != nil {
				d.mu.Lock()
				d.refused = append(d.refused, err.Error())
				d.mu.Unlock()
				write(proto.Error{V: proto.Version, Type: "error", ID: &id, Error: proto.ErrorBody{Code: proto.CodeBadRequest, Message: err.Error()}})
				continue
			}
			d.mu.Lock()
			d.made = &r
			d.mu.Unlock()
			reply(id, "checkpoint.new", proto.CheckpointResult{Checkpoint: d.checkpoint(r, "open", nil)})
		case "checkpoint.wait":
			go func() {
				select {
				case a := <-d.answer:
					d.mu.Lock()
					r := *d.made
					d.mu.Unlock()
					reply(id, "checkpoint.wait", proto.CheckpointResult{Checkpoint: d.checkpoint(r, "answered", &a)})
				case <-ctx.Done():
				}
			}()
		default:
			reply(id, env.Type, map[string]any{})
		}
	}
}

func (d *oldDaemon) checkpoint(r oldCheckpointNew, state string, a *proto.CheckpointAnswer) proto.Checkpoint {
	cp := proto.Checkpoint{ID: "cp_old1", Kind: r.Kind, State: state, Title: r.Title, Options: r.Options, FreeText: r.FreeText, Answer: a}
	for _, v := range r.Variants {
		cp.Variants = append(cp.Variants, proto.Variant{Label: v.Label, Path: v.Path})
	}
	return cp
}

// card waits for the card the CLI opened.
func (d *oldDaemon) card(t *testing.T) oldCheckpointNew {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		d.mu.Lock()
		m := d.made
		d.mu.Unlock()
		if m != nil {
			return *m
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("no card was opened")
	return oldCheckpointNew{}
}

// ravenryOn runs the CLI (0.2.0) in a pane of the daemon on sock.
func (e *env) ravenryOn(sock string, args ...string) func() (string, int) {
	c := e.ravenry("0.2.0", args...)
	c.Env = append(slices.Clone(e.vars), "RAVENRY_SOCKET="+sock)
	testenv.Check(e.t, c.Env)
	return startCmd(e.t, c)
}

// ravenry ask --recommended B --because ... in a pane of a ravenryd from
// before the mark: the card is made, the mark carried by B's label (which
// the hub reads as the mark and cuts), why under the question, words
// taken on the ask; the option printed is as the agent gave it.
func TestRecommendedOnAnOlderDaemon(t *testing.T) {
	for _, tc := range []struct {
		name, version string
		refusals      int
	}{
		// Its version says it is older: fitted before it is sent.
		{"known older", "0.1.108", 0},
		// Its version does not say (as new as this CLI) yet it refuses: tried again without each field.
		{"refuses unforeseen", "0.2.0", 2},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			sock := filepath.Join(e.dir, "old.sock")
			d := startOldDaemon(t, sock, tc.version)
			done := e.ravenryOn(sock, "ask", "What should the readout show?", "--option", "The closest chord", "--option", "The notes it hears", "--option", "Nothing", "--recommended", "B", "--because", "It never names a chord wrong.")
			cp := d.card(t)
			if got := cp.Options; len(got) != 3 || got[1] != "The notes it hears (recommended)" || got[0] != "The closest chord" || got[2] != "Nothing" {
				t.Fatalf("options: %q", got)
			}
			if cp.Title != "What should the readout show?\nWhy B: It never names a chord wrong." {
				t.Fatalf("title: %q", cp.Title)
			}
			if tc.refusals == 0 && !cp.FreeText {
				t.Fatal("an ask on an older ravenryd says free_text, so the person's words are taken")
			}
			d.mu.Lock()
			refused := slices.Clone(d.refused)
			d.mu.Unlock()
			if len(refused) != tc.refusals {
				t.Fatalf("refusals: %q", refused)
			}
			d.answer <- proto.CheckpointAnswer{Choice: intp(1), Option: "The notes it hears (recommended)"}
			out, code := done()
			if code != 0 || lastLine(out) != "The notes it hears" {
				t.Fatalf("ask printed %q (%d)", out, code)
			}
			if !strings.Contains(out, "older than --recommended: B is marked by its label instead") || !strings.Contains(out, "older than --because: why is under the question instead") {
				t.Fatalf("no note on stderr: %q", out)
			}
		})
	}
}

// ravenry pick --recommended Diagram on an older ravenryd: the variant's
// label carries the mark; the label picked is printed as the agent gave it.
func TestRecommendedPickOnAnOlderDaemon(t *testing.T) {
	e := newEnv(t)
	sock := filepath.Join(e.dir, "old.sock")
	d := startOldDaemon(t, sock, "0.1.108")
	var pics []string
	for _, n := range []string{"letters.png", "diagram.png"} {
		f := filepath.Join(e.dir, n)
		os.WriteFile(f, []byte("\x89PNG\r\n\x1a\n"), 0o600)
		pics = append(pics, f)
	}
	done := e.ravenryOn(sock, "pick", "Which chord readout?", "--variant", "Letters="+pics[0], "--variant", "Diagram="+pics[1], "--recommended", "Diagram", "--because", "Six strings at a glance.")
	cp := d.card(t)
	if len(cp.Variants) != 2 || cp.Variants[0].Label != "Letters" || cp.Variants[1].Label != "Diagram (recommended)" {
		t.Fatalf("variants: %+v", cp.Variants)
	}
	if cp.Title != "Which chord readout?\nWhy B: Six strings at a glance." || cp.FreeText {
		t.Fatalf("pick: %+v", cp)
	}
	d.answer <- proto.CheckpointAnswer{Pick: &proto.Pick{Label: "Diagram (recommended)"}}
	if out, code := done(); code != 0 || lastLine(out) != "Diagram" {
		t.Fatalf("pick printed %q (%d)", out, code)
	}
}

// The mark's words that do not fit a label (an option is at most 100
// bytes) go under the question instead; the card is still made.
func TestRecommendedWithNoRoomInTheLabel(t *testing.T) {
	long := strings.Repeat("x", 95)
	p := map[string]any{"kind": "ask", "title": "Which?", "options": []string{"A", long}, "recommended": 1, "because": "Shorter."}
	notes := fitFor("checkpoint.new", p, "0.1.108")
	if _, ok := p["recommended"]; ok {
		t.Fatal("recommended still sent")
	}
	if _, ok := p["because"]; ok {
		t.Fatal("because still sent")
	}
	if got := p["options"].([]string)[1]; got != long {
		t.Fatalf("option changed: %q", got)
	}
	if p["title"] != "Which?\nWhy B: Shorter.\nRecommended: B." {
		t.Fatalf("title: %q", p["title"])
	}
	if len(notes) != 2 {
		t.Fatalf("notes: %q", notes)
	}
	// "(my pick)" when "(recommended)" does not fit.
	if l, ok := markLabel(strings.Repeat("y", 52), maxLabelBytes); !ok || !strings.HasSuffix(l, " (my pick)") {
		t.Fatalf("label: %q", l)
	}
	// A daemon as new as this CLI, or of a version it cannot read, gets every field.
	for _, v := range []string{version, ""} {
		p := map[string]any{"kind": "ask", "title": "Which?", "options": []string{"A", "B"}, "recommended": 1, "because": "Why."}
		if n := fitFor("checkpoint.new", p, v); len(n) != 0 || p["recommended"] != 1 || p["because"] != "Why." || p["free_text"] != nil {
			t.Fatalf("%q: %v %v", v, p, n)
		}
	}
}

// A field nobody listed, refused somewhere inside the request, is left out
// wherever it is.
func TestRemoveKeyNested(t *testing.T) {
	p := map[string]any{"variants": []map[string]any{{"label": "A", "shade": 1}, {"label": "B"}}, "secret": map[string]any{"to": "run", "shade": true}}
	n, ok := dropField("checkpoint.new", "shade", p, "0.1.10")
	if !ok || !strings.Contains(n, `"shade"`) {
		t.Fatalf("%v %q", ok, n)
	}
	if fmt.Sprint(p) != fmt.Sprint(map[string]any{"variants": []map[string]any{{"label": "A"}, {"label": "B"}}, "secret": map[string]any{"to": "run"}}) {
		t.Fatalf("%v", p)
	}
	if _, ok := dropField("checkpoint.new", "nowhere", p, "0.1.10"); ok {
		t.Fatal("a field not sent was dropped")
	}
}

func intp(i int) *int { return &i }

// A person's terminal answer names an option an older ravenryd keeps with
// the mark's words, by its words alone (or with them).
func TestMatchOptionWithTheMark(t *testing.T) {
	opts := []string{"One", "Two (recommended)"}
	for v, want := range map[string]int{"One": 0, "Two": 1, "Two (recommended)": 1, "Two (my pick)": 1, "Three": -1} {
		if got := matchOption(opts, v); got != want {
			t.Errorf("%q: %d, want %d", v, got, want)
		}
	}
}
