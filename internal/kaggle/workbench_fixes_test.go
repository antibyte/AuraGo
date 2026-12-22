package kaggle

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"
)

// cancelFixture is a writable service whose Kaggle routes can be held open. held receives the path of
// every request that reached the hold point.
type cancelFixture struct {
	s    *Service
	held chan string
	hold func(path string, n int) bool
	mu   sync.Mutex
	n    map[string]int
}

func newCancelFixture(t *testing.T) *cancelFixture {
	t.Helper()
	s := newTestService(t)
	snap := s.current()
	snap.Config.ReadOnly, snap.Config.AllowCreate, snap.Config.AllowDownload = false, true, true
	s.current = func() Snapshot { return snap }
	s.secrets = fixtureSecrets{}
	f := &cancelFixture{s: s, held: make(chan string, 4), n: map[string]int{}}
	release := make(chan struct{})
	c := fixtureClient(t, func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		path := r.URL.Path[strings.LastIndex(r.URL.Path, "/")+1:]
		f.mu.Lock()
		f.n[path]++
		held := f.hold != nil && f.hold(path, f.n[path])
		f.mu.Unlock()
		if held {
			f.held <- path
			select {
			case <-release:
			case <-r.Context().Done():
			}
			return
		}
		switch path {
		case "IntrospectToken":
			io.WriteString(w, `{"active":true,"username":"owner"}`)
		case "UploadDatasetFile":
			io.WriteString(w, `{"token":"opaque","createUrl":"https://storage.invalid/object"}`)
		case "DownloadDataset":
			w.Header().Set("Location", "https://storage.invalid/object")
			w.WriteHeader(302)
		default:
			io.WriteString(w, `{}`)
		}
	})
	t.Cleanup(func() { close(release) })
	c.http.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	s.clientFactory = func(Credentials, time.Duration) (*Client, error) { return c, nil }
	return f
}

func (f *cancelFixture) start(t *testing.T, request Request) string {
	t.Helper()
	result, err := f.s.Execute(context.Background(), request, Access{true, true, true, true, true})
	if err != nil {
		t.Fatal(err)
	}
	return result.Job.ID
}

func (f *cancelFixture) wait(t *testing.T) {
	t.Helper()
	select {
	case <-f.held:
	case <-time.After(10 * time.Second):
		t.Fatal("the job never reached the hold point")
	}
}

var createDatasetRequest = Request{Domain: "datasets", Operation: "create_dataset", Parameters: []byte(`{"slug":"cats","title":"Cats"}`)}

func TestKaggleCancelBeforeMutationIsCancelled(t *testing.T) {
	f := newCancelFixture(t)
	// The first identity read is Execute's, the second the job's.
	f.hold = func(path string, n int) bool { return path == "IntrospectToken" && n == 2 }
	id := f.start(t, createDatasetRequest)
	f.wait(t)
	if err := f.s.Cancel(context.Background(), id); err != nil {
		t.Fatal(err)
	}
	if j := waitKaggleJob(t, f.s, id, "cancelled"); j.Error != "" || j.Result != nil && string(j.Result) != "{}" {
		t.Fatalf("cancelled job carries %q %s", j.Error, j.Result)
	}
}

func TestKaggleCancelDuringMutationStaysUnknown(t *testing.T) {
	f := newCancelFixture(t)
	f.hold = func(path string, _ int) bool { return path == "CreateDataset" }
	id := f.start(t, createDatasetRequest)
	f.wait(t)
	if err := f.s.Cancel(context.Background(), id); err != nil {
		t.Fatal(err)
	}
	if j := waitKaggleJob(t, f.s, id, "unknown"); !strings.Contains(j.Error, "unknown") {
		t.Fatalf("error %q", j.Error)
	}
}

func TestKaggleShutdownIsNotAUserCancel(t *testing.T) {
	f := newCancelFixture(t)
	f.hold = func(path string, n int) bool { return path == "IntrospectToken" && n == 2 }
	id := f.start(t, createDatasetRequest)
	f.wait(t)
	f.s.cancel()
	waitKaggleJob(t, f.s, id, "failed")
}

func TestKaggleUploadCancelHonesty(t *testing.T) {
	for _, stage := range []string{"slot", "put"} {
		t.Run(stage, func(t *testing.T) {
			f := newCancelFixture(t)
			p, err := f.s.CreateProject(context.Background(), "Upload")
			if err != nil {
				t.Fatal(err)
			}
			if _, err = f.s.WriteFile(context.Background(), p.ID, "a.csv", strings.NewReader("n\n"), nil); err != nil {
				t.Fatal(err)
			}
			f.hold = func(path string, _ int) bool { return stage == "slot" && path == "UploadDatasetFile" }
			f.s.storageFactory = func(context.Context, string, time.Duration) (*http.Client, error) {
				return &http.Client{Transport: fixtureTransport(func(r *http.Request) (*http.Response, error) {
					f.held <- "PUT"
					<-r.Context().Done()
					return nil, r.Context().Err()
				})}, nil
			}
			id := f.start(t, Request{Domain: "datasets", Operation: "upload_dataset_file", ProjectID: p.ID, File: "a.csv", Parameters: []byte(`{}`)})
			f.wait(t)
			if err := f.s.Cancel(context.Background(), id); err != nil {
				t.Fatal(err)
			}
			want := map[string]string{"slot": "cancelled", "put": "unknown"}[stage]
			waitKaggleJob(t, f.s, id, want)
		})
	}
}

type heldReader struct {
	started, release chan struct{}
	ctx              context.Context
	data             io.Reader
	once             sync.Once
}

func newHeldReader(data string) *heldReader {
	return &heldReader{started: make(chan struct{}), release: make(chan struct{}), ctx: context.Background(), data: strings.NewReader(data)}
}

func (r *heldReader) Read(p []byte) (int, error) {
	r.once.Do(func() { close(r.started) })
	select {
	case <-r.release:
		return r.data.Read(p)
	case <-r.ctx.Done():
		return 0, r.ctx.Err()
	}
}

func (r *heldReader) Close() error { return nil }

func TestKaggleDownloadCancelIsCancelled(t *testing.T) {
	f := newCancelFixture(t)
	p, err := f.s.CreateProject(context.Background(), "Download")
	if err != nil {
		t.Fatal(err)
	}
	f.s.storageFactory = func(context.Context, string, time.Duration) (*http.Client, error) {
		return &http.Client{Transport: fixtureTransport(func(r *http.Request) (*http.Response, error) {
			body := newHeldReader("data")
			body.ctx = r.Context()
			go func() { <-body.started; f.held <- "body" }()
			return &http.Response{StatusCode: 200, Header: http.Header{}, Body: body, ContentLength: -1}, nil
		})}, nil
	}
	id := f.start(t, Request{Domain: "datasets", Operation: "download_dataset", ProjectID: p.ID, File: "d.zip", Parameters: []byte(`{"ownerSlug":"owner","datasetSlug":"cats"}`)})
	f.wait(t)
	if err := f.s.Cancel(context.Background(), id); err != nil {
		t.Fatal(err)
	}
	waitKaggleJob(t, f.s, id, "cancelled")
}

func TestKaggleRequestNotSentIsNotUncertain(t *testing.T) {
	c := fixtureClient(t, func(http.ResponseWriter, *http.Request) { t.Error("request sent") })
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	op, _ := Lookup("datasets", "create_dataset")
	_, err := c.Call(ctx, op, struct{}{})
	var api *APIError
	if !errors.Is(err, context.Canceled) || errors.As(err, &api) {
		t.Fatalf("%v", err)
	}
}

func TestKaggleTransfersDoNotHoldTheFileLock(t *testing.T) {
	s := newTestService(t)
	ctx := context.Background()
	p, err := s.CreateProject(ctx, "Parallel")
	if err != nil {
		t.Fatal(err)
	}
	slow := newHeldReader("slow")
	done := make(chan error, 1)
	go func() {
		_, err := s.WriteFileVersion(ctx, p.ID, "slow.bin", "*", slow, nil)
		done <- err
	}()
	<-slow.started
	if _, err = s.WriteFile(ctx, p.ID, "other.txt", strings.NewReader("quick"), nil); err != nil {
		t.Fatal(err)
	}
	if err = s.RemoveFile(p.ID, "other.txt"); err != nil {
		t.Fatal(err)
	}
	// The target appears while the bytes arrive: publication must see it.
	if _, err = s.WriteFile(ctx, p.ID, "slow.bin", strings.NewReader("first"), nil); err != nil {
		t.Fatal(err)
	}
	close(slow.release)
	if err = <-done; !errors.Is(err, ErrFileConflict) {
		t.Fatalf("stale publication: %v", err)
	}
	files, err := s.Files(p.ID)
	entries, _ := os.ReadDir(filepath.Join(s.Root, p.ID))
	if err != nil || len(files) != 1 || len(entries) != 1 || len(s.staging) != 0 {
		t.Fatalf("leftovers: %v %v %v", files, entries, s.staging)
	}
}

func TestKaggleParallelTransfersRespectQuota(t *testing.T) {
	s := newTestService(t)
	snap := s.current()
	snap.Config.MaxStorageMB = 1
	s.current = func() Snapshot { return snap }
	ctx := context.Background()
	p, err := s.CreateProject(ctx, "Quota")
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 2)
	var readers []*heldReader
	for _, name := range []string{"a.bin", "b.bin"} {
		r := newHeldReader(strings.Repeat("x", 600<<10))
		readers = append(readers, r)
		go func() {
			_, err := s.WriteFile(ctx, p.ID, name, r, nil)
			done <- err
		}()
		<-r.started
	}
	for _, r := range readers {
		close(r.release)
	}
	failed := 0
	for range readers {
		if err := <-done; err != nil {
			if !errors.Is(err, errTransferLimit) {
				t.Fatal(err)
			}
			failed++
		}
	}
	used, err := s.storageBytes()
	if err != nil || failed != 1 || used != 600<<10 {
		t.Fatalf("failed=%d used=%d %v", failed, used, err)
	}
}

func TestKagglePollEndsRunsOfAPreviousAccount(t *testing.T) {
	ctx := context.Background()
	for _, state := range []string{"remote_running", "cancel_requested"} {
		t.Run(state, func(t *testing.T) {
			s, _ := newNotebookPollService(t)
			id := seedNotebookJob(t, s, state, `{"ref":"/code/previous/analysis","versionNumber":1}`, time.Minute)
			if _, err := s.Store.db.Exec(`UPDATE jobs SET account='previous' WHERE id=?`, id); err != nil {
				t.Fatal(err)
			}
			// A failed identity read decides nothing.
			working := s.clientFactory
			broken := fixtureClient(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(500) })
			s.clientFactory = func(Credentials, time.Duration) (*Client, error) { return broken, nil }
			s.pollRemote()
			if j, _ := s.Store.Get(ctx, id); j.Status != state {
				t.Fatalf("unverified account ended the job: %s", j.Status)
			}
			s.clientFactory = working
			s.pollRemote()
			s.pollRemote()
			j, _ := s.Store.Get(ctx, id)
			if j.Status != "unknown" || j.Error != `This run belongs to the previous Kaggle account "previous"; check it on Kaggle` {
				t.Fatalf("%s %q", j.Status, j.Error)
			}
			if _, err := s.Store.ResolveUnknown(ctx, id); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestKaggleStagingSweep(t *testing.T) {
	data := t.TempDir()
	dir := filepath.Join(data, "kaggle", "projects", newID())
	if err := os.MkdirAll(filepath.Join(dir, stagingPrefix+newID()), 0700); err != nil {
		t.Fatal(err)
	}
	stale := filepath.Join(dir, stagingPrefix+newID())
	keep := []string{
		filepath.Join(dir, "data.csv"),
		filepath.Join(dir, stagingPrefix+"short"),
		filepath.Join(dir, stagingPrefix+newID()+".bak"),
		filepath.Join(data, "kaggle", "projects", stagingPrefix+newID()),
	}
	for _, path := range append(keep, stale) {
		if err := os.WriteFile(path, []byte("x"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	s, err := NewService(context.Background(), data, newTestService(t).current)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if _, err := os.Lstat(stale); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("stale staging file kept")
	}
	for _, path := range keep {
		if _, err := os.Lstat(path); err != nil {
			t.Fatal(err)
		}
	}
	if entries, _ := os.ReadDir(dir); len(entries) != 4 {
		t.Fatalf("entries %v", entries)
	}
}

func TestKaggleLateProgressKeepsTheStatus(t *testing.T) {
	s := newTestService(t)
	ctx := context.Background()
	for _, tc := range []struct{ from, write, want string }{
		{"queued", "running", "running"},
		{"running", "running", "running"},
		{"completed", "running", "completed"},
		{"failed", "running", "failed"},
		{"cancelled", "queued", "cancelled"},
		{"unknown", "running", "unknown"},
		{"resolved_unknown", "running", "resolved_unknown"},
		{"remote_running", "running", "remote_running"},
		{"cancel_requested", "running", "cancel_requested"},
		{"running", "cancelled", "cancelled"},
		{"remote_running", "unknown", "unknown"},
	} {
		id := newID()
		if _, _, err := s.Store.admit(ctx, Job{ID: id, Account: "owner", Domain: "datasets", Operation: "create_dataset", Hash: id, Request: []byte(`{}`)}); err != nil {
			t.Fatal(err)
		}
		for _, status := range []string{tc.from, tc.write} {
			if err := s.Store.update(ctx, id, status, 0, nil, ""); err != nil {
				t.Fatal(err)
			}
		}
		if j, _ := s.Store.Get(ctx, id); j.Status != tc.want {
			t.Errorf("%s then %s = %s, want %s", tc.from, tc.write, j.Status, tc.want)
		}
	}
}

func TestKaggleJobSubject(t *testing.T) {
	project := newID()
	long := strings.Repeat("ä", 300)
	for _, tc := range []struct {
		domain, operation, file, params string
		want                            *JobSubject
	}{
		{"datasets", "create_dataset", "", `{"ownerSlug":"o","slug":"cats","title":"Cats","description":"secret text","files":[{"token":"upload:x"}]}`, &JobSubject{Ref: "o/cats", Title: "Cats"}},
		{"datasets", "download_dataset", "local.zip", `{"ownerSlug":"o","datasetSlug":"cats"}`, &JobSubject{Ref: "o/cats", File: "local.zip"}},
		{"datasets", "download_dataset", "local.zip", `{"ownerSlug":"o","datasetSlug":"cats","fileName":"a.csv"}`, &JobSubject{Ref: "o/cats", File: "a.csv"}},
		{"datasets", "upload_dataset_file", "a.csv", `{}`, &JobSubject{File: "a.csv"}},
		{"models", "create_model", "", `{"ownerSlug":"o","slug":"m","title":"M"}`, &JobSubject{Ref: "o/m", Title: "M"}},
		{"models", "create_model_instance", "", `{"ownerSlug":"o","modelSlug":"m","body":{"framework":"MODEL_FRAMEWORK_PY_TORCH","instanceSlug":"2b"}}`, &JobSubject{Ref: "o/m/pyTorch/2b"}},
		{"models", "delete_model_instance", "", `{"ownerSlug":"o","modelSlug":"m","framework":"MODEL_FRAMEWORK_TENSOR_FLOW_2","instanceSlug":"x"}`, &JobSubject{Ref: "o/m/tensorFlow2/x"}},
		{"notebooks", "save_kernel", "", `{"slug":"o/book","newTitle":"Book","text":"import os","kernelExecutionType":"SAVE_AND_RUN_ALL"}`, &JobSubject{Ref: "o/book", Title: "Book", Run: true}},
		{"notebooks", "save_kernel", "", `{"slug":"o/book","newTitle":"` + long + `","kernelExecutionType":"QUICK_SAVE"}`, &JobSubject{Ref: "o/book", Title: strings.Repeat("ä", 200)}},
		{"notebooks", "delete_kernel", "", `{"userName":"o","kernelSlug":"book"}`, &JobSubject{Ref: "o/book"}},
		{"notebooks", "download_kernel_output", "out.bin", `{"ownerSlug":"o","kernelSlug":"book","filePath":"https://x.invalid/f"}`, &JobSubject{Ref: "o/book"}},
		{"notebooks", "cancel_kernel_session", "", `{"kernelSessionId":7}`, &JobSubject{}},
		{"competitions", "create_submission", "", `{"competitionName":"titanic","blobFileTokens":"upload:x","submissionDescription":"d"}`, &JobSubject{Ref: "titanic"}},
		{"benchmarks", "create_benchmark_task", "", `{"slug":"o/task","text":"source"}`, &JobSubject{Ref: "task"}},
		{"benchmarks", "publish_benchmark_task", "", `{"slug":{"ownerSlug":"o","taskSlug":"task"}}`, &JobSubject{Ref: "task"}},
		{"benchmarks", "batch_schedule_benchmark_task_runs", "", `{"taskSlugs":[{"ownerSlug":"o","taskSlug":"task"}]}`, &JobSubject{Ref: "task", Run: true}},
		{"datasets", "list_datasets", "", `{"search":"cats"}`, nil},
	} {
		if tc.want != nil {
			tc.want.Project = project
		}
		request, _ := json.Marshal(Request{Domain: tc.domain, Operation: tc.operation, ProjectID: project, File: tc.file, Parameters: []byte(tc.params)})
		if got := jobSubject(tc.domain, tc.operation, request); !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%s %s: %+v, want %+v", tc.operation, tc.params, got, tc.want)
		}
	}
}

func TestKaggleFileOrderTitleRunesAndErrorTexts(t *testing.T) {
	s := newTestService(t)
	ctx := context.Background()
	if _, err := s.CreateProject(ctx, strings.Repeat("猫", 200)); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreateProject(ctx, strings.Repeat("猫", 201)); err == nil {
		t.Fatal("title limit ignored")
	}
	p, err := s.CreateProject(ctx, "Order")
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"b.txt", "C.txt", "a.txt"} {
		if _, err = s.WriteFile(ctx, p.ID, name, strings.NewReader("x"), nil); err != nil {
			t.Fatal(err)
		}
	}
	files, err := s.Files(p.ID)
	if err != nil || len(files) != 3 || files[0].Name != "a.txt" || files[1].Name != "b.txt" || files[2].Name != "C.txt" {
		t.Fatalf("%v %v", files, err)
	}
	c := fixtureClient(t, func(w http.ResponseWriter, _ *http.Request) { io.WriteString(w, "<html>") })
	op, _ := Lookup("datasets", "list_datasets")
	if _, err = c.Call(ctx, op, struct{}{}); err == nil || err.Error() != "Kaggle returned an unreadable answer" || NotFound(err) {
		t.Fatalf("%v", err)
	}
	c.base = "http://127.0.0.1:1/"
	if _, err = c.Call(ctx, op, struct{}{}); err == nil || err.Error() != "Kaggle could not be reached" || NotFound(err) {
		t.Fatalf("%v", err)
	}
}
