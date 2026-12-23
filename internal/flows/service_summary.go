package flows

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

// The start page cards show when a flow runs and where its last run failed. Both are
// read-only additions to FlowSummary: nothing is stored, and only a fixed set of values
// leaves the server.

// ScheduleBrief is the part of a schedule trigger a flow card puts into words. The cron
// expression and every other parameter stay out.
type ScheduleBrief struct {
	Mode     string   `json:"mode"`
	Time     string   `json:"time,omitempty"`
	Minutes  int      `json:"minutes,omitempty"`
	Hours    int      `json:"hours,omitempty"`
	Day      int      `json:"day,omitempty"`
	Weekdays []string `json:"weekdays,omitempty"`
}

var (
	scheduleModes    = []string{"interval_minutes", "interval_hours", "daily", "weekdays", "weekly", "monthly", "cron"}
	scheduleWeekdays = []string{"mon", "tue", "wed", "thu", "fri", "sat", "sun"}
	scheduleTime     = regexp.MustCompile(`^([01]?\d|2[0-3]):[0-5]\d$`)
)

// maxStepNameRunes bounds the name of a failed step in the list answer.
const maxStepNameRunes = 80

// scheduleBrief reads the schedule of a trigger node. A value outside the fixed sets is
// left out; a mode outside them drops the whole brief.
func scheduleBrief(params map[string]any) *ScheduleBrief {
	mode, _ := params["mode"].(string)
	if mode == "" {
		mode = "daily"
	}
	if !slices.Contains(scheduleModes, mode) {
		return nil
	}
	brief := &ScheduleBrief{Mode: mode}
	number := func(name string, fallback, max int) int {
		n := fallback
		switch v := params[name].(type) {
		case float64:
			n = int(v)
		case int:
			n = v
		}
		if n < 1 || n > max {
			return 0
		}
		return n
	}
	switch mode {
	case "interval_minutes":
		brief.Minutes = number("minutes", 15, 30)
	case "interval_hours":
		brief.Hours = number("hours", 1, 12)
	case "cron":
	default:
		clock, ok := params["time"].(string)
		if !ok {
			clock = "07:00"
		}
		if scheduleTime.MatchString(clock) {
			brief.Time = clock
		}
		if mode == "monthly" {
			brief.Day = number("day", 1, 31)
		}
		if mode == "weekly" {
			list, _ := params["weekdays"].([]any)
			for _, day := range scheduleWeekdays {
				if slices.Contains(list, any(day)) {
					brief.Weekdays = append(brief.Weekdays, day)
				}
			}
		}
	}
	return brief
}

// failedStep names the step that stopped a run.
type failedStep struct {
	nodeID, nodeKey string
}

// failedSteps returns, for each of the given runs that has one, its last step with status
// error. It is one query for the whole list.
func (s *Store) failedSteps(ctx context.Context, runIDs []string) (map[string]failedStep, error) {
	out := map[string]failedStep{}
	if len(runIDs) == 0 {
		return out, nil
	}
	args := make([]any, len(runIDs))
	for i, id := range runIDs {
		args[i] = id
	}
	rows, err := s.db.QueryContext(ctx, `SELECT run_id, node_id, node_key FROM flow_run_steps WHERE status = 'error' AND run_id IN (`+
		strings.TrimSuffix(strings.Repeat("?,", len(runIDs)), ",")+`) ORDER BY run_id, seq`, args...)
	if err != nil {
		return nil, fmt.Errorf("query failed steps: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var runID string
		var step failedStep
		var nodeID, nodeKey sql.NullString
		if err := rows.Scan(&runID, &nodeID, &nodeKey); err != nil {
			return nil, fmt.Errorf("scan failed step: %w", err)
		}
		step.nodeID, step.nodeKey = nodeID.String, nodeKey.String
		out[runID] = step // ordered by seq: the last one wins
	}
	return out, rows.Err()
}

// stepName is the label the flow's draft gives the step, else the key the run stored, cut to
// maxStepNameRunes.
func stepName(nodes []Node, step failedStep) string {
	name := step.nodeKey
	for _, n := range nodes {
		if n.ID == step.nodeID && strings.TrimSpace(n.Label) != "" {
			name = strings.TrimSpace(n.Label)
			break
		}
	}
	if runes := []rune(name); len(runes) > maxStepNameRunes {
		name = string(runes[:maxStepNameRunes-1]) + "…"
	}
	return name
}
