package rtlsdr

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
	"time"

	"aurago/internal/dockerutil"
)

func TestRTLSDRContainerRequests(t *testing.T) {
	device := &Device{Node: "/dev/bus/usb/001/020", Group: 46, Serial: "fixture-serial", ID: "1-3"}
	public, err := json.Marshal(device)
	if err != nil || bytes.Contains(public, []byte("serial")) || bytes.Contains(public, []byte(device.Node)) {
		t.Fatal("private USB fields in public response")
	}
	for _, audioOnly := range []bool{false, true} {
		t.Run(fmt.Sprintf("audioOnly=%t", audioOnly), func(t *testing.T) {
			requests := make(chan string, 4)
			engine := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/version" {
					fmt.Fprint(w, `{"ApiVersion":"1.45","MinAPIVersion":"1.25"}`)
					return
				}
				if r.Method != "POST" {
					t.Errorf("unexpected method %s", r.Method)
				}
				switch {
				case strings.HasSuffix(r.URL.Path, "/images/create"):
					requests <- "pull"
					if r.URL.Query().Get("fromImage") != RuntimeImage || !strings.Contains(RuntimeImage, "@sha256:") {
						t.Error("unpinned image pull")
					}
					fmt.Fprint(w, `{"status":"downloaded"}`)
				case strings.HasSuffix(r.URL.Path, "/containers/create"):
					requests <- "create"
					var body struct {
						Image, User string
						Labels      map[string]string
						Env         []string
						HostConfig  struct {
							NetworkMode                                   string
							Privileged, ReadonlyRootfs                    bool
							CapAdd, CapDrop, SecurityOpt, Binds, GroupAdd []string
							Devices                                       []map[string]string
							Memory, PidsLimit                             int64
							Tmpfs                                         map[string]string
							LogConfig                                     struct{ Config map[string]string }
						}
					}
					if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
						t.Error(err)
						return
					}
					if r.URL.Query().Get("name") != "fixture" || body.Image != RuntimeImage || body.User != "1001:1002" || body.Labels["io.aurago.rtl-sdr.owner"] != "/radio" || body.Labels["io.aurago.rtl-sdr.device"] != "fixture-key" {
						t.Error("lost image, user or ownership binding")
					}
					h := body.HostConfig
					if h.Privileged || !h.ReadonlyRootfs || h.NetworkMode != "none" || len(h.CapAdd) != 0 || !reflect.DeepEqual(h.CapDrop, []string{"ALL"}) || !reflect.DeepEqual(h.SecurityOpt, []string{"no-new-privileges:true"}) {
						t.Error("receiver isolation changed")
					}
					if !reflect.DeepEqual(h.Binds, []string{"/radio:/data:ro", "/radio/run:/run/aurago-rtlsdr:rw"}) || !strings.Contains(h.Tmpfs["/tmp"], "nosuid,nodev") || h.Memory != 1536<<20 || h.PidsLimit != 256 || h.LogConfig.Config["max-size"] != "2m" || h.LogConfig.Config["max-file"] != "2" {
						t.Errorf("unexpected mounts or limits: %+v", h)
					}
					if audioOnly {
						if len(h.Devices) != 0 || len(h.GroupAdd) != 0 || !reflect.DeepEqual(body.Env, []string{"RTL_SDR_SERIAL="}) {
							t.Error("offline ASR received a USB mapping")
						}
					} else if !reflect.DeepEqual(h.Devices, []map[string]string{{"PathOnHost": device.Node, "PathInContainer": device.Node, "CgroupPermissions": "rw"}}) || !reflect.DeepEqual(h.GroupAdd, []string{"46"}) || !reflect.DeepEqual(body.Env, []string{"RTL_SDR_SERIAL=" + device.Serial}) {
						t.Error("wrong USB mapping")
					}
					w.WriteHeader(http.StatusCreated)
				case strings.HasSuffix(r.URL.Path, "/containers/fixture/start"):
					requests <- "start"
					w.WriteHeader(http.StatusNoContent)
				default:
					t.Errorf("unknown engine path: %s", r.URL.Path)
					w.WriteHeader(404)
				}
			}))
			defer engine.Close()
			client := dockerutil.NewClientWithDialer("fixture", func(ctx context.Context) (net.Conn, error) {
				return (&net.Dialer{}).DialContext(ctx, "tcp", engine.Listener.Addr().String())
			}, time.Second*5, time.Second*2)
			defer client.CloseIdleConnections()
			m := Manager{directory: "/radio", name: "fixture"}
			spec := receiverContainer{key: "fixture-key", dataPath: "/radio", runPath: "/radio/run", gid: 1002}
			if !audioOnly {
				spec.device = device
			}
			if err := m.createContainer(t.Context(), client, spec); err == nil {
				t.Fatal("accepted root user")
			}
			spec.uid = 1001
			if err := m.pull(t.Context(), client); err != nil {
				t.Fatal(err)
			}
			if err := m.createContainer(t.Context(), client, spec); err != nil {
				t.Fatal(err)
			}
			if len(requests) != 3 || <-requests != "pull" || <-requests != "create" || <-requests != "start" {
				t.Fatal("incorrect engine request sequence")
			}
		})
	}
}

func TestRTLSDRWorkerCaptureTrailers(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.URL.Path != "/capture" {
			t.Errorf("unexpected request %s", r.URL.Path)
		}
		seconds := r.URL.Query().Get("seconds")
		if seconds == "8" {
			http.Error(w, "unavailable", 503)
			return
		}
		w.Header().Set("Trailer", "X-Capture-Status, X-Capture-Seconds, X-Capture-Gaps")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("fLaC-test"))
		w.Header().Set("X-Capture-Seconds", "4.25")
		w.Header().Set("X-Capture-Gaps", "2")
		if seconds == "5" {
			w.Header().Set("X-Capture-Status", "complete")
		}
		if seconds == "6" {
			w.Header().Set("X-Capture-Status", "partial")
		}
	})
	// Native receiver hosts use the actual socket transport. On Windows run
	// the same HTTP protocol over loopback without Unix path-length constraints.
	var worker *Worker
	if runtime.GOOS == "windows" {
		srv := httptest.NewServer(handler)
		defer srv.Close()
		worker = NewWorker("")
		worker.client.Transport.(*http.Transport).DialContext = func(ctx context.Context, _, _ string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, "tcp", srv.Listener.Addr().String())
		}
	} else {
		socket := filepath.Join(t.TempDir(), "worker.sock")
		listener, err := net.Listen("unix", socket)
		if err != nil {
			t.Fatal(err)
		}
		srv := http.Server{Handler: handler}
		defer srv.Close()
		go srv.Serve(listener)
		worker = NewWorker(socket)
	}
	defer worker.client.CloseIdleConnections()
	for _, duration := range []int{5, 6, 7, 8} {
		var dst bytes.Buffer
		info, err := worker.Capture(t.Context(), duration, &dst)
		if duration == 5 && err != nil || duration != 5 && !errors.Is(err, ErrUnavailable) {
			t.Fatalf("seconds %d: unexpected error %v", duration, err)
		}
		if duration != 8 && (info.Seconds != 4.25 || info.Gaps != 2 || dst.String() != "fLaC-test") {
			t.Fatalf("lost audio or trailers: %+v", info)
		}
		if duration == 8 && dst.Len() != 0 {
			t.Fatal("wrote an error response into recording")
		}
	}
}
