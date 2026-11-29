package agent

import openai "github.com/sashabaranov/go-openai"

// tubeWatchSchema describes the tubewatch tool. It appears only while the server
// publishes the TubeWatch service and the owner lets the agent operate the
// virtual desktop (resolveToolFeatureState), and it is non-displacing
// (prompts.NonDisplacingTools). Parameter names avoid url/host/link words: the
// service fetches only its own allowlisted YouTube hosts, never agent targets.
func tubeWatchSchema() openai.Tool {
	return tool("tubewatch",
		"Followed YouTube channels in the owner's TubeWatch desktop app: list unseen videos or channels, add or remove a channel, set its mode, or get the summary of a listed video. Summaries are delivered only to the owner's configured TubeWatch channel; this tool never sends messages.",
		schema(map[string]interface{}{
			"operation": operationProperty("list_new and list_channels read; add_channel, remove_channel and set_mode change the list; summarize_video returns or requests a summary",
				[]string{"list_new", "list_channels", "add_channel", "remove_channel", "set_mode", "summarize_video"}),
			"channel": prop("string", "list_new: optional UC... channel ID filter"),
			"limit":   prop("integer", "list_new: 1-50, default 20"),
			"query":   prop("string", "list_channels: optional text filter on title or handle"),
			"input":   prop("string", "add_channel: @handle, youtube.com channel or video address, or UC... channel ID"),
			"mode": map[string]interface{}{"type": "string", "enum": []string{"list", "notify", "summarize"},
				"description": "add_channel (default list) and set_mode (required): list, notify or summarize"},
			"include_shorts": prop("boolean", "add_channel, set_mode: also list Shorts (default false)"),
			"id":             prop("string", "remove_channel, set_mode: UC... channel ID from list_channels"),
			"video":          prop("string", "summarize_video: YouTube video address or 11-character video ID of a video TubeWatch lists"),
		}, "operation"),
	)
}
