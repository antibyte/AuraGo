package server

import (
	"aurago/internal/storymaker"
	"aurago/internal/storymaker/render"
	"context"
)

// Use only the registered local track explicitly attached to a create request.
// A music job with no GenerateKey cannot request synthesis.
func (j *storymakerAgentJob) prepareTrack(ctx context.Context) string {
	if j.payload.MusicTrack == "" {
		return ""
	}
	if ctx.Err() != nil || j.deps.ReadOnly() {
		return render.CodeMusicIncomplete
	}
	story := j.readStory(ctx)
	if story == nil || story.Music == nil || story.Music.Mode != "file" || story.Music.Track != j.payload.MusicTrack {
		return render.CodeMusicIncomplete
	}
	if storymaker.MusicVolume(story.Music) == 0 {
		return ""
	}
	id := j.job.ProjectID
	queued, joined, err := j.rt.enqueueGated(j.rt.narrate, render.EnqueueRequest{ProjectID: id, Kind: render.KindMusic, Coalesce: true, Payload: storymakerMusicPayload{ProjectID: id}})
	if err != nil || j.waitNarration(ctx, queued.ID, storymakerAgentNarrateWait, joined) != "" {
		return render.CodeMusicIncomplete
	}
	return ""
}
