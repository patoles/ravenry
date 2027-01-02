package server

import (
	"regexp"
	"strings"
)

// The recommended mark (an ask's option or a pick's variant the agent
// recommends): its index, and why in the agent's words. An older way of
// saying it, a label ending in "(recommended)" or "(my pick)" in any case,
// is read as the mark and cut from the label, so every card shows it alike.

const maxBecause = 500

// maxAbout: the line under an option, one short line on the card.
const maxAbout = 200

var markWords = regexp.MustCompile(`(?i)\s*[(\[](recommended|my pick)[)\]]\s*$`)

// CutMark is a label without its "(recommended)" or "(my pick)" ending, and
// whether it had one. A label that is only the mark stays as it is.
func CutMark(label string) (string, bool) {
	loc := markWords.FindStringIndex(label)
	if loc == nil {
		return label, false
	}
	cut := strings.TrimSpace(label[:loc[0]])
	if cut == "" {
		return label, false
	}
	return cut, true
}

// markLabels cuts the mark from labels, in place, and gives the index of
// the first one that carried it (-1: none).
func markLabels(labels []string) int {
	first := -1
	for i, l := range labels {
		if c, ok := CutMark(l); ok {
			labels[i] = c
			if first < 0 {
				first = i
			}
		}
	}
	return first
}

// checkRecommended: the recommended index within n labels (or the one a
// label carried), and why with it. Returns the index to keep (nil: none).
func checkRecommended(rec *int, because string, n, fromLabel int) (*int, error) {
	if rec == nil && fromLabel >= 0 {
		k := fromLabel
		rec = &k
	}
	if rec == nil {
		if because != "" {
			return nil, bad("because goes with recommended: why that option")
		}
		return nil, nil
	}
	if *rec < 0 || *rec >= n {
		return nil, bad("recommended is an index into the options or variants, 0 to %d", n-1)
	}
	if len(because) > maxBecause || !plainText(because) {
		return nil, bad("because is at most %d bytes on one line", maxBecause)
	}
	k := *rec
	return &k, nil
}

// checkAbout: what each of an ask's n options means, in their order. All
// empty is none.
func checkAbout(about []string, n int) ([]string, error) {
	if len(about) == 0 {
		return nil, nil
	}
	if len(about) != n {
		return nil, bad("about has one line per option, in their order: %d for %d options", len(about), n)
	}
	any := false
	for i, a := range about {
		if len(a) > maxAbout || !plainText(a) {
			return nil, bad("about %d is at most %d bytes on one line", i, maxAbout)
		}
		any = any || a != ""
	}
	if !any {
		return nil, nil
	}
	return append([]string(nil), about...), nil
}
