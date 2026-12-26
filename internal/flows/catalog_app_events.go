package flows

import (
	"fmt"
	"strconv"
)

func appEventTrigger(interval ParamSpec) triggerType {
	events := []string{"planner_operational_issue", "flow_recovered", "stock_low", "stock_recovered", "infra_down", "infra_recovered", "tubewatch_new_video", "tubewatch_summary_ready", "storymaker_ready", "storymaker_failed", "edition_ready", "delivery_failed", "egg_hatched", "nest_cleared"}
	var options []Option
	events = append(events, "radar_down", "radar_recovered")
	samples := map[string]map[string]any{}
	for _, event := range events {
		options = append(options, option(event, "event_"+event))
		samples[event] = map[string]any{"event": event, "resource_id": "sample", "event_id": "sample-1"}
	}
	samples["planner_operational_issue"] = map[string]any{"event": "planner_operational_issue", "resource_id": "sample", "issue_id": "problem", "source": "flow", "severity": "error"}
	samples["flow_recovered"] = map[string]any{"event": "flow_recovered", "resource_id": "sample", "flow_id": "sample"}
	for _, event := range []string{"egg_hatched", "nest_cleared"} {
		samples[event] = map[string]any{"event": event, "nest_id": "nest", "egg_id": "egg"}
	}
	for _, event := range []string{"infra_down", "infra_recovered"} {
		samples[event]["node_id"] = "sample"
	}
	for _, event := range []string{"radar_down", "radar_recovered"} {
		samples[event] = map[string]any{"event": event, "event_id": "sample-1", "outage_id": "outage-1",
			"resource_id": "ip:192.168.1.50", "device_id": "ip:192.168.1.50", "device_name": "NAS",
			"ip": "192.168.1.50", "time": sampleTime, "outage_seconds": 60}
	}
	for _, event := range []string{"storymaker_ready", "storymaker_failed"} {
		samples[event]["project_id"] = "sample"
		samples[event]["job_id"] = "job"
		samples[event]["revision"] = "r2"
	}
	samples["edition_ready"]["edition_id"] = "sample"
	samples["edition_ready"]["revision"] = "2"
	samples["delivery_failed"]["edition_id"] = "sample"
	samples["delivery_failed"]["channel"] = "email"
	samples["stock_low"]["item_id"] = "sample"
	samples["stock_recovered"]["item_id"] = "sample"
	for _, event := range []string{"tubewatch_new_video", "tubewatch_summary_ready"} {
		samples[event]["video_id"] = "sample"
		samples[event]["channel_id"] = "channel"
	}
	samples["storymaker_ready"]["output_path"] = "Shared/example.mp4"

	flag := &Visibility{Param: "event", Equals: []string{"planner_operational_issue"}}
	return withEventSamples(missionTriggerType(TypeTriggerAppEvent, "checks", true, []ParamSpec{
		{Name: "event", Kind: ParamSelect, Default: events[0], LabelKey: "easydrag.param.app_event", Options: options},
		{Name: "resource", Kind: ParamText, LabelKey: "easydrag.param.app_resource"},
		{Name: "issue_source", Kind: ParamText, LabelKey: "easydrag.param.issue_source", VisibleIf: flag},
		{Name: "severity", Kind: ParamText, LabelKey: "easydrag.param.issue_severity", VisibleIf: flag},
		{Name: "observations", Kind: ParamNumber, LabelKey: "easydrag.param.observations", Default: 2.0, VisibleIf: &Visibility{Param: "event", Equals: []string{"infra_down", "infra_recovered"}}},
		interval,
	}, func(p map[string]any) (string, map[string]any, error) {
		event, err := choose(p, "event", events[0], events...)
		if err != nil {
			return "", nil, err
		}
		resource := textParam(p, "resource")
		if len(resource) > 128 || HasTemplate(resource) {
			return "", nil, fmt.Errorf("invalid resource id")
		}
		cfg := map[string]any{"app_resource": resource}
		switch event {
		case "planner_operational_issue":
			cfg["planner_issue_source"] = textParam(p, "issue_source")
			cfg["planner_issue_severity"] = textParam(p, "severity")
			return event, cfg, nil
		case "egg_hatched", "nest_cleared":
			return event, cfg, nil
		case "infra_down", "infra_recovered":
			count := 2
			if x := textParam(p, "observations"); x != "" {
				count, err = strconv.Atoi(x)
				if err != nil || count < 1 || count > 120 {
					return "", nil, fmt.Errorf("expected 1 to 120 observations")
				}
			}
			cfg["app_observations"] = count
		}
		cfg["app_event"] = event
		return "app_event", cfg, nil
	}, samples[events[0]]), samples)
}
