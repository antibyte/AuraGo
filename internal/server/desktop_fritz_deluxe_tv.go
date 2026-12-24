package server

import (
	"context"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"aurago/internal/config"
	fb "aurago/internal/fritzbox"
	"aurago/internal/mediabins"
)

type deluxeChannel struct{ ID, Name, Query string }
type deluxeStream struct {
	id, dir, owner string
	converted      bool
	startFailed    bool // Only read after done closes.
	done           chan struct{}
	cancel         context.CancelFunc
	last           atomic.Int64
}

var deluxeTune = regexp.MustCompile(`^[a-zA-Z0-9.,_-]{1,512}$`)
var deluxeTuneFields = strings.Fields("avm fe freq bw msys mtype sr specinv plp t2id sm c2tft ds isi sid pids")
var deluxeMediaFile = regexp.MustCompile(`^(index\.m3u8|seg[0-9]{1,12}\.ts)$`)

// FRITZ!Box Cable expects its SAT>IP parameter order. In particular, sorting
// the parameters can make RTSP SETUP fail with 403 even for a free station.
// Validate the decoded fields and reconstruct the query without URL authority,
// escapes or duplicate options. Also validate profiles from older releases.
func deluxeTuneQuery(raw string) string {
	if len(raw) > 1536 {
		return ""
	}
	q, err := url.ParseQuery(raw)
	if err != nil || q.Get("msys") != "dvbc" || q.Get("freq") == "" || q.Get("pids") == "" {
		return ""
	}
	parts := strings.Split(raw, "&")
	for i, part := range parts {
		key, _, ok := strings.Cut(part, "=")
		if !ok || !slices.Contains(deluxeTuneFields, key) || len(q[key]) != 1 || !deluxeTune.MatchString(q.Get(key)) {
			return ""
		}
		parts[i] = key + "=" + q.Get(key)
	}
	query := strings.Join(parts, "&")
	// Older Vault profiles stored the alphabetized form. Restore the native
	// order on use, keeping the channel ID, favorites and Vault intact.
	if q.Has("avm") && query == strings.ReplaceAll(q.Encode(), "%2C", ",") {
		parts = parts[:0]
		for _, key := range deluxeTuneFields {
			if q.Has(key) {
				parts = append(parts, key+"="+q.Get(key))
			}
		}
		query = strings.Join(parts, "&")
	}
	return query
}

// FFmpeg's RTSP UDP source filter can fail with a dual-stack router name.
// Resolve only the configured router, never the address in a playlist.
func deluxeCableSource(ctx context.Context, host, raw string) string {
	query := deluxeTuneQuery(raw)
	if query == "" {
		return ""
	}
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	addresses, err := net.DefaultResolver.LookupNetIP(ctx, "ip4", host)
	if err != nil {
		return ""
	}
	for _, address := range addresses {
		ip := address.Unmap()
		if ip.Is4() && (ip.IsGlobalUnicast() || ip.IsLinkLocalUnicast() || ip.IsLoopback()) {
			return "rtsp://" + ip.String() + ":554/?" + query
		}
	}
	return ""
}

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
		query := deluxeTuneQuery(u.RawQuery)
		if query == "" {
			continue
		}
		q := u.Query()
		id := fb.Fingerprint(router, label, q.Get("sid"))
		if seen[id] {
			// Duplicate names used the sorted representation for their stable ID.
			id = fb.Fingerprint(router, label, strings.ReplaceAll(q.Encode(), "%2C", ","))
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

// tvCommand runs with d.mu held. Only a new tuner needs a deferred response.
func (d *deluxeSession) tvCommand(w http.ResponseWriter, r *http.Request, cfg *config.Config, s *Server, path string) *deluxeStream {
	var input struct {
		Playlist, Channel, Revision string
		Convert                     bool
	}
	if !deluxeBody(w, r, &input) {
		return nil
	}
	if path == "channels" {
		if input.Revision != d.generation {
			jsonError(w, "conflict", 409)
			return nil
		}
		raw := input.Playlist
		if raw == "" {
			raw, _ = d.box.CablePlaylist()
		}
		list := deluxeCableList(raw, d.profile.Router)
		if len(list) == 0 {
			jsonError(w, "playlist", 422)
			return nil
		}
		old := d.profile.Channels
		d.profile.Channels = list
		if d.persist(r.Context(), s) != nil {
			d.profile.Channels = old
			jsonError(w, "save_failed", 500)
			return nil
		}
		d.generation = deluxeID()
		d.channels(w)
		return nil
	}
	if len(d.streams) >= 4 {
		jsonError(w, "busy", 429)
		return nil
	}
	for _, ch := range d.profile.Channels {
		if ch.ID != input.Channel {
			continue
		}
		src := deluxeCableSource(r.Context(), d.profile.Connection.Host, ch.Query)
		if src == "" {
			jsonError(w, "unavailable", 502)
			return nil
		}
		bin, e := mediabins.Resolve(cfg.Tools.MediaConversion.FFmpegPath, []string{"ffmpeg"})
		if e != nil {
			jsonError(w, "ffmpeg", 503)
			return nil
		}
		dir, e := os.MkdirTemp("", "aurago-dvbc-")
		if e != nil {
			jsonError(w, "unavailable", 500)
			return nil
		}
		ctx, cancel := context.WithCancel(d.ctx)
		st := &deluxeStream{id: deluxeID(), dir: dir, cancel: cancel, owner: deluxeViewer(r), done: make(chan struct{})}
		st.last.Store(time.Now().Unix())
		st.converted = input.Convert || !strings.Contains(strings.ToUpper(ch.Name), "HD")
		d.streams[st.id] = st
		go d.monitorTV(ctx, st, bin, src)
		return st
	}
	jsonError(w, "unavailable", 404)
	return nil
}

// FFmpeg atomically renames the first playlist after writing its first segment.
// A process that merely started may still fail during RTSP setup.
func (st *deluxeStream) publish(w http.ResponseWriter, r *http.Request, timeout time.Duration) {
	deadline := time.NewTimer(timeout)
	defer deadline.Stop()
	poll := time.NewTicker(150 * time.Millisecond)
	defer poll.Stop()
	playlist := filepath.Join(st.dir, "index.m3u8")
	for {
		select {
		case <-r.Context().Done():
			st.cancel()
			return
		case <-st.done:
			if st.startFailed {
				jsonError(w, "ffmpeg", http.StatusServiceUnavailable)
				return
			}
			jsonError(w, "unavailable", http.StatusBadGateway)
			return
		case <-deadline.C:
			st.cancel()
			jsonError(w, "unavailable", http.StatusGatewayTimeout)
			return
		case <-poll.C:
			if info, err := os.Stat(playlist); err != nil || info.Size() == 0 {
				continue
			}
			select {
			case <-st.done:
				jsonError(w, "unavailable", http.StatusBadGateway)
			default:
				st.last.Store(time.Now().Unix())
				deluxeJSON(w, map[string]any{"id": st.id, "url": deluxeRoot + "tv/sessions/" + st.id + "/index.m3u8", "converted": st.converted})
			}
			return
		}
	}
}
func deluxeHLSArgs(convert bool, audio int) []string {
	a := []string{"-map", "0:v:0", "-map", "0:a:" + strconv.Itoa(audio) + "?", "-sn", "-dn"}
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
func (d *deluxeSession) monitorTV(ctx context.Context, st *deluxeStream, bin, src string) {
	// All media work shares one startup deadline and tuner reservation.
	go func() {
		defer close(st.done)
		input := []string{"-protocol_whitelist", "rtsp,rtp,udp,tcp", "-rtsp_transport", "udp", "-rtsp_flags", "filter_src", "-timeout", "10000000", "-i", src}
		st.startFailed = !deluxeRunTV(ctx, bin, input, st.dir, st.converted)
	}()
	defer func() {
		st.cancel()
		<-st.done
		d.mu.Lock()
		delete(d.streams, st.id)
		d.mu.Unlock()
		os.RemoveAll(st.dir)
	}()
	tick := time.NewTicker(5 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-st.done:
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
		w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
	} else {
		w.Header().Set("Content-Type", "video/mp2t")
	}
	st.last.Store(time.Now().Unix())
	http.ServeFile(w, r, file)
}
