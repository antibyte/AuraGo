package server

import (
	"context"
	"net/http"
	"testing"

	"aurago/internal/desktop"
)

// A render leaves an .mp4, or an .m4a when only the sound was asked for; both can be downloaded, and only under the
// name the job stored.
func TestVideoStudioExportFileServesVideoAndSound(t *testing.T) {
	s, readToken, writeToken := videoStudioAPIFixture(t)
	project, _ := videoStudioAPICreate(t, s, writeToken)
	svc, _, err := s.getDesktopService(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct{ ext, other, contentType string }{
		{".mp4", ".m4a", "video/mp4"},
		{".m4a", ".mp4", "audio/mp4"},
	} {
		job, remove := videoStudioFakeJob(t, s, project.ID, "render", "succeeded")
		job.Artifact = &videoStudioArtifact{Name: job.ID + tc.ext, Path: "exports/" + job.ID + tc.ext, Size: 6}
		if err := svc.WriteFileBytes(context.Background(), videoStudioProjectPath(project.ID)+"/"+job.Artifact.Path, []byte("export"), desktop.SourceUser); err != nil {
			t.Fatal(err)
		}
		base := "/projects/" + project.ID + "/exports/" + job.ID
		if got := videoStudioAPIRequest(s, readToken, http.MethodGet, base+tc.ext, nil, nil); got.Code != http.StatusOK || got.Header().Get("Content-Type") != tc.contentType || got.Body.String() != "export" {
			t.Errorf("%s export: %d %q %q", tc.ext, got.Code, got.Header().Get("Content-Type"), got.Body.String())
		}
		if got := videoStudioAPIRequest(s, readToken, http.MethodGet, base+tc.other, nil, nil); got.Code != http.StatusNotFound {
			t.Errorf("the %s export was served as %s: %d", tc.ext, tc.other, got.Code)
		}
		remove()
	}
}
