package cydcreator

import (
	"context"
	"errors"
	"regexp"
	"strings"
)

var (
	ErrSimulationUnsupported = errors.New("unsupported CYD simulation profile")
	simPC                    = regexp.MustCompile(`(?i)\b(0x[0-9a-f]{8}):0x[0-9a-f]{8}\b`)
	simBoot                  = regexp.MustCompile(`\[I\] boot complete, free heap [0-9]+, largest block [0-9]+`)
)

type simEvidence struct {
	expected                         string
	matched, outOfOrder              bool
	starts, boots                    int
	panic, limited, setup, completed bool
	trace                            []string
}

// Never pass firmware-supplied strings to a repair prompt or execute them.
func (e *simEvidence) record(event SimulatorEvent) error {
	switch event.Type {
	case "complete":
		e.completed = true
	case "limitation":
		e.limited = true
	case "serial":
		for _, line := range strings.Split(event.Text, "\n") {
			switch {
			case strings.Contains(line, "[I] CYD Creator template "):
				e.starts++
				if strings.Contains(line, e.expected) {
					e.matched = true
				} else {
					e.outOfOrder = true
				}
			case simBoot.MatchString(line):
				e.boots++
				if !e.matched {
					e.outOfOrder = true
				}
			case strings.Contains(line, "Guru Meditation Error"), strings.Contains(line, "panic'ed"), strings.Contains(line, "abort() was called"), strings.Contains(line, "Task watchdog got triggered"):
				e.panic = true
			case strings.Contains(line, "touch: profile default calibration"), strings.Contains(line, "wifi: portal"), strings.Contains(line, "wifi: setup"):
				e.setup = true
			case e.panic && strings.Contains(line, "Backtrace:") && len(e.trace) == 0:
				for _, pair := range simPC.FindAllStringSubmatch(line, 64) {
					e.trace = append(e.trace, pair[1])
				}
			}
		}
	}
	return nil
}

func (s *Service) evaluateSimulation(ctx context.Context, req SimulationRequest, result *SimulationResult) {
	var first simEvidence
	for i := 0; i < 2; i++ {
		e := simEvidence{expected: ", build " + req.BuildID + ", board " + req.Board.ID + ","}
		err := s.simulator.Run(ctx, req, nil, e.record)
		switch {
		case errors.Is(err, ErrSimulationUnsupported):
			result.Status, result.Reason = SimUnsupported, "profile"
			return
		case err != nil || !e.completed || e.limited:
			result.Reason = "runtime"
			return
		case !e.matched || e.outOfOrder:
			result.Reason = "identity"
			return
		case !e.panic && !e.setup && e.starts == 1 && e.boots == 1 && i == 0:
			result.Status, result.Reason, result.Confirmed = SimPassed, "", false
			return
		case e.starts > 1 && !e.panic:
			result.Reason = "resets"
			return
		case e.setup && !e.panic:
			result.Status, result.Reason = SimSetup, "setup"
			return
		case !e.panic || len(e.trace) == 0:
			result.Reason = "uncertain"
			return
		}
		if i == 0 {
			first = e
			continue
		}
		if strings.Join(e.trace, ",") != strings.Join(first.trace, ",") {
			result.Reason = "unstable"
			return
		}
		frames, err := s.decodeBacktrace(ctx, req.BuildID, e.trace, true)
		if err != nil {
			result.Reason = "backtrace"
			return
		}
		for _, f := range frames {
			if f.Line <= 0 || !strings.HasPrefix(f.File, "src/app/") || !IsEditablePath(f.File) {
				continue
			}
			result.Status, result.Reason, result.Confirmed = SimCrash, "app", true
			result.Diagnostic = &Diagnostic{File: f.File, Line: f.Line, Severity: SeverityError, Message: "Reproducible firmware panic during isolated startup. Inspect this application frame and fix the runtime error."}
			return
		}
		result.Reason = "unresolved"
	}
}
