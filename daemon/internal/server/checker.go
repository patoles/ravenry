package server

import (
	"fmt"
	"path/filepath"
	"strings"
)

// The checker's panes (docs/CHECKER.md section 2). The hub starts a
// piece of work's checker in a pane labelled ravenry.role=checker, with
// ravenry.copy its own copy of the commit it checks. The daemon holds it
// to its own panes, whatever its prompt says:
//
//   - typing, settling, leasing, closing, restarting or overriding a pane
//     it did not start (the worker's above all) is refused at once, with
//     no drive checkpoint to ask the person: a checker never drives the
//     worker;
//   - it may not change any ravenry.* label, its own included (it would
//     drop its role);
//   - a pane it starts is a checker's pane too (the same labels), and
//     starts inside its copy.

const (
	labelRole = "ravenry.role"
	labelCopy = "ravenry.copy"
	roleCheck = "checker"
)

// checkerLabels returns a pane's labels when it is a checker's pane, else nil.
func (s *Server) checkerLabels(id string) map[string]string {
	if id == "" {
		return nil
	}
	p, err := s.o.Manager.Get(id)
	if err != nil {
		return nil
	}
	l := p.Info().Labels
	if l[labelRole] != roleCheck {
		return nil
	}
	return l
}

// checkerRefusal is why a checker's pane may not act on another pane.
func checkerRefusal(from, target, verb string) error {
	return fmt.Errorf("refused: pane %s is a checker's, and a checker may only %s the panes it started, never pane %s (the worker's or anyone's)", from, verb, target)
}

// checkerNewPane fills a new pane's labels and checks its folder when a
// checker's pane starts it; nil labels mean it is not a checker's.
func checkerNewPane(parent map[string]string, cwd string, labels map[string]string) (map[string]string, error) {
	if parent == nil {
		return labels, nil
	}
	copyDir := parent[labelCopy]
	if copyDir != "" {
		c := filepath.Clean(cwd)
		if cwd == "" || !filepath.IsAbs(cwd) || (c != copyDir && !strings.HasPrefix(c, strings.TrimSuffix(copyDir, "/")+"/")) {
			return nil, fmt.Errorf("refused: a checker starts panes only inside its own copy (%s)", copyDir)
		}
	}
	out := map[string]string{}
	for k, v := range labels {
		out[k] = v
	}
	for k, v := range parent {
		if strings.HasPrefix(k, "ravenry.") {
			out[k] = v
		}
	}
	return out, nil
}

// forbidden is a refusal with the code forbidden and no checkpoint.
func forbidden(msg string) error { return driveErr{msg: msg} }
