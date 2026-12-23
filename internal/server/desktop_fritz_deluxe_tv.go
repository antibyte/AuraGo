package server

import (
	"context"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
	"time"

	"aurago/internal/config"
	fb "aurago/internal/fritzbox"
	"aurago/internal/mediabins"
)

type deluxeChannel struct{ ID, Name, Query string }
type deluxeStream struct {
	dir, owner string
	cancel     context.CancelFunc
	last       atomic.Int64
}

var deluxeTune = regexp.MustCompile(`^[a-zA-Z0-9.,_-]{1,512}$`)
var deluxeMediaFile = regexp.MustCompile(`^(index\.m3u8|seg[0-9]{1,12}\.ts)$`)

// Treat a playlist as tuning data. Do not retain its authority, schemes,
// credentials, paths, redirects, custom headers or arbitrary FFmpeg options.
func deluxeCableList(raw, router string) []deluxeChannel {
	var channels []deluxeChannel
	seen := map[string]bool{}
	name := ""
	for _, line := range strings.Split(raw, "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "#EXTINF:") {
			_, name, _ = strings.Cut(line, ",")
			name = strings.TrimSpace(name)
			continue
		}
		if name == "" || strings.HasPrefix(line, "#") || line == "" {
			continue
		}
		label := name
		name = ""
		u, e := url.Parse(line)
		if e != nil || u.Scheme != "rtsp" || u.User != nil || u.Hostname() == "" || u.Path != "/" && u.Path != "" || u.Fragment != "" || len(label) > 192 || len(u.RawQuery) > 1536 {
			continue
		}
		q, e := url.ParseQuery(u.RawQuery)
		if e != nil || q.Get("msys") != "dvbc" || q.Get("freq") == "" || q.Get("pids") == "" {
			continue
		}
		valid := true
		for key, v := range q {
			if !strings.Contains(" avm freq bw msys mtype sr specinv pids fe plp t2id sm c2tft ds isi sid ", " "+key+" ") || strings.Contains(key, " ") || len(v) != 1 || !deluxeTune.MatchString(v[0]) {
				valid = false
			}
		}
		if !valid {
			continue
		}
		query := strings.ReplaceAll(q.Encode(), "%2C", ",")
		id := fb.Fingerprint(router, label, q.Get("sid"))
		if seen[id] {
			id = fb.Fingerprint(router, label, query)
		}
		if seen[id] {
			continue
		}
		seen[id] = true
		channels = append(channels, deluxeChannel{id, label, query})
		if len(channels) >= 1200 {
			break
		}
	}
	return channels
}
func (d *deluxeSession) channels(w http.ResponseWriter) {
	if d.profile.Channels == nil && d.box.Find("X_AVM-DE_Media").Type != "" {
		if raw, e := d.box.CablePlaylist(); e == nil {
			d.profile.Channels = deluxeCableList(raw, d.profile.Router)
		}
		if d.profile.Channels == nil {
			d.profile.Channels = []deluxeChannel{}
		}
	}
	list := []map[string]string{}
	for _, ch := range d.profile.Channels {
		list = append(list, map[string]string{"id": ch.ID, "name": ch.Name})
	}
	deluxeJSON(w, map[string]any{"channels": list, "revision": d.generation})
}
func (d *deluxeSession) tvCommand(w http.ResponseWriter, r *http.Request, cfg *config.Config, s *Server, path string) {
	var input struct {
		Playlist, Channel, Revision string
		Convert                     bool
	}
	if !deluxeBody(w, r, &input) {
		return
	}
	if path == "channels" {
		if input.Revision != d.generation {
			jsonError(w, "conflict", 409)
			return
		}
		raw := input.Playlist
		if raw == "" {
			raw, _ = d.box.CablePlaylist()
		}
		list := deluxeCableList(raw, d.profile.Router)
		if len(list) == 0 {
			jsonError(w, "playlist", 422)
			return
		}
		old := d.profile.Channels
		d.profile.Channels = list
		if d.persist(r.Context(), s) != nil {
			d.profile.Channels = old
			jsonError(w, "save_failed", 500)
			return
		}
		d.generation = deluxeID()
		d.channels(w)
		return
	}
	if len(d.streams) >= 4 {
		jsonError(w, "busy", 429)
		return
	}
	for _, ch := range d.profile.Channels {
		if ch.ID != input.Channel {
			continue
		}
		bin, e := mediabins.Resolve(cfg.Tools.MediaConversion.FFmpegPath, []string{"ffmpeg"})
		if e != nil {
			jsonError(w, "ffmpeg", 503)
			return
		}
		dir, e := os.MkdirTemp("", "aurago-dvbc-")
		if e != nil {
			jsonError(w, "unavailable", 500)
			return
		}
		id := deluxeID()
		ctx, cancel := context.WithCancel(d.ctx)
		st := &deluxeStream{dir: dir, cancel: cancel, owner: deluxeViewer(r)}
		st.last.Store(time.Now().Unix())
		src := "rtsp://" + d.profile.Connection.Host + ":554/?" + ch.Query
		args := []string{"-nostdin", "-loglevel", "error", "-protocol_whitelist", "rtsp,rtp,udp,tcp", "-rtsp_transport", "udp", "-rtsp_flags", "filter_src", "-timeout", "10000000", "-i", src}
		args = append(args, deluxeHLSArgs(input.Convert || !strings.Contains(strings.ToUpper(ch.Name), "HD"))...)
		cmd := exec.CommandContext(ctx, bin, args...)
		cmd.Dir = dir
		if r.Context().Err() != nil || cmd.Start() != nil {
			cancel()
			os.RemoveAll(dir)
			jsonError(w, "ffmpeg", 503)
			return
		}
		d.streams[id] = st
		go d.monitorTV(ctx, id, st, cmd)
		deluxeJSON(w, map[string]string{"id": id, "url": deluxeRoot + "tv/sessions/" + id + "/index.m3u8"})
		return
	}
	jsonError(w, "unavailable", 404)
}
func deluxeHLSArgs(convert bool) []string {
	a := []string{"-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn"}
	if convert {
		a = append(a, "-vf", "bwdif=mode=send_frame:deint=interlaced", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-threads", "3", "-force_key_frames", "expr:gte(t,n_forced*2)")
	} else {
		a = append(a, "-c:v", "copy")
	}
	return append(a, "-c:a", "aac", "-ac", "2", "-f", "hls", "-hls_time", "2", "-hls_list_size", "6", "-hls_flags", "delete_segments+temp_file", "-hls_segment_filename", "seg%d.ts", "index.m3u8")
}
func deluxeViewer(r *http.Request) string {
	var values []string
	for _, name := range []string{sessionCookieName, deluxeCookie} {
		if c, e := r.Cookie(name); e == nil {
			values = append(values, c.Value)
		}
	}
	return fb.Fingerprint(values...)
}
func (d *deluxeSession) monitorTV(ctx context.Context, id string, st *deluxeStream, cmd *exec.Cmd) {
	done := make(chan struct{})
	go func() { _ = cmd.Wait(); close(done) }()
	defer func() {
		st.cancel()
		<-done
		d.mu.Lock()
		delete(d.streams, id)
		d.mu.Unlock()
		os.RemoveAll(st.dir)
	}()
	tick := time.NewTicker(5 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-done:
			return
		case <-ctx.Done():
			return
		case <-tick.C:
			if time.Now().Unix()-st.last.Load() > 35 {
				return
			}
		}
	}
}
func (d *deluxeSession) serveStream(w http.ResponseWriter, r *http.Request, path string) {
	id, name, _ := strings.Cut(path, "/")
	d.mu.Lock()
	st := d.streams[id]
	d.mu.Unlock()
	if st == nil || st.owner != deluxeViewer(r) || d.ctx.Err() != nil {
		http.NotFound(w, r)
		return
	}
	if r.Method == "DELETE" && name == "" {
		st.cancel()
		w.WriteHeader(204)
		return
	}
	if r.Method != "GET" || !deluxeMediaFile.MatchString(name) {
		http.NotFound(w, r)
		return
	}
	file := filepath.Join(st.dir, name)
	if name == "index.m3u8" {
		// Wait only for the initial playlist. HLS clients otherwise exhaust retries before the first keyframe.
		for i := 0; i < 100; i++ {
			if _, e := os.Stat(file); e == nil {
				break
			}
			d.mu.Lock()
			active := d.streams[id] == st
			d.mu.Unlock()
			if !active {
				break
			}
			select {
			case <-r.Context().Done():
				return
			case <-d.ctx.Done():
				return
			case <-time.After(150 * time.Millisecond):
			}
		}
		w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
	} else {
		w.Header().Set("Content-Type", "video/mp2t")
	}
	st.last.Store(time.Now().Unix())
	http.ServeFile(w, r, file)
}
