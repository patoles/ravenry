package server

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"ravenryd/internal/client"
	"ravenryd/internal/proto"
	"ravenryd/internal/testprog"
)

// A checker's pane (docs/CHECKER.md section 2, checker.go): it drives only
// the panes it started, never the worker's, and asks nobody; it changes no
// ravenry.* label; a pane it starts is a checker's too, inside its copy.
func TestCheckerDrivesOnlyItsOwnPanes(t *testing.T) {
	d := startDaemon(t)
	person := d.dial(client.Options{Name: "app"})
	copyDir := t.TempDir()
	worker := newPane(t, person, map[string]any{"command": []string{"/bin/cat"}, "name": "the worker"})
	send := func(pane, text string) string {
		return fmt.Sprintf(`pane.send {"pane":%q,"input":[{"text":%q,"mode":"raw"}]}`, pane, text)
	}
	argv, env := testprog.Command("agent")
	env["RAVENRY_TESTPROG_STEPS"] = strings.Join([]string{
		send(worker.ID, "rm -rf .\r"),
		fmt.Sprintf(`pane.lease {"pane":%q,"ttl_ms":60000}`, worker.ID),
		fmt.Sprintf(`pane.update {"pane":%q,"labels":{"x":"y"}}`, worker.ID),
		fmt.Sprintf(`pane.close {"pane":%q}`, worker.ID),
		`pane.new {"command":["/bin/cat"],"cwd":"/"}`,
		fmt.Sprintf(`pane.new {"command":["/bin/cat"],"cwd":%q}`, copyDir),
		send("$PANE", "mine\r"),
		`pane.update {"pane":"$PANE","labels":{"ravenry.role":null}}`,
	}, "\n")
	labels := map[string]string{"ravenry.role": "checker", "ravenry.work": "w0123456789abcde", "ravenry.copy": copyDir}
	checker := newPane(t, person, map[string]any{"command": argv, "env": env, "name": "checker", "labels": labels})
	for i, verb := range []string{"type into", "lease", "relabel", "close"} {
		if l := stepLine(t, person, checker.ID, i); l != fmt.Sprintf("step %d forbidden", i) {
			t.Fatalf("a checker trying to %s the worker's pane: %s", verb, l)
		}
	}
	if l := stepLine(t, person, checker.ID, 4); l != "step 4 forbidden" {
		t.Fatalf("a checker starting a pane outside its copy: %s", l)
	}
	l5 := stepLine(t, person, checker.ID, 5)
	var made struct{ Pane proto.Pane }
	json.Unmarshal([]byte(strings.TrimPrefix(l5, "step 5 ok ")), &made)
	if !strings.HasPrefix(l5, "step 5 ok") || made.Pane.Labels["ravenry.role"] != "checker" || made.Pane.Labels["ravenry.copy"] != copyDir {
		t.Fatalf("a pane the checker started in its copy: %s", l5)
	}
	if l := stepLine(t, person, checker.ID, 6); !strings.HasPrefix(l, "step 6 ok") {
		t.Fatalf("a checker typing into its own pane: %s", l)
	}
	// Nothing reached the worker, and no drive checkpoint asks the person.
	for _, in := range inputs(t, person, worker.ID) {
		t.Fatalf("the checker's input reached the worker: %+v", in)
	}
	for _, cp := range call[proto.CheckpointListResult](t, person, "checkpoint.list", map[string]any{}).Checkpoints {
		if cp.Kind == "drive" {
			t.Fatalf("a checker's refusal opened a drive checkpoint: %+v", cp)
		}
	}
	// Its own panes' role: changing it is refused too.
	if l := stepLine(t, person, checker.ID, 7); l != "step 7 forbidden" {
		t.Fatalf("a checker dropping the role of its pane: %s", l)
	}
}
