package fritzbox

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"

	"aurago/internal/config"
)

// Connection contains transport settings only. No agent policy travels with it.
type Connection struct {
	Host                      string
	Port, WebPort             int
	HTTPS, InsecureSkipVerify bool
	Username, Password        string
}
type Desktop struct {
	*Client
	Info     *SystemInfo
	Services []Service
}
type Service struct {
	Type        string `xml:"serviceType"`
	Control     string `xml:"controlURL"`
	Description string `xml:"SCPDURL"`
	Actions     map[string]bool
}
type trDevice struct {
	Services []Service  `xml:"serviceList>service"`
	Devices  []trDevice `xml:"deviceList>device"`
}

var ErrUnsupported = errors.New("unsupported router function")
var ErrConflict = errors.New("router state changed")
var ErrPending = errors.New("waiting for device")
var serviceURN = regexp.MustCompile(`^urn:(dslforum-org|schemas-upnp-org):service:([a-zA-Z0-9_-]+):[0-9]+$`)
var trPath = regexp.MustCompile(`^/[a-zA-Z0-9_./-]+$`)
var routerHost = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9.-]*$`)

// WebOrigin is safe to open independently of TR-064 availability.
func (c Connection) WebOrigin() string {
	if len(c.Host) > 253 || !routerHost.MatchString(c.Host) || c.WebPort < 0 || c.WebPort > 65535 {
		return ""
	}
	return buildWebURL(c.Host, c.HTTPS, c.WebPort)
}

func (s Service) Kind() string {
	if m := serviceURN.FindStringSubmatch(s.Type); len(m) > 0 {
		return m[2]
	}
	return ""
}
func (s Service) Has(action string) bool { return s.Actions[action] }
func (d *Desktop) Find(kind string) Service {
	for _, s := range d.Services {
		if s.Kind() == kind {
			return s
		}
	}
	return Service{}
}
func (d *Desktop) act(s Service, action string, args map[string]string) (map[string]string, error) {
	if !s.Has(action) {
		return nil, ErrUnsupported
	}
	return d.SOAP(s.Type, s.Control, action, args)
}
func (d *Desktop) WebURL() string   { return d.webURL }
func (d *Desktop) Identity() string { return d.Info.Serial + "|" + d.Info.ModelName }
func (d *Desktop) getLocal(path string, limit int64) ([]byte, error) {
	if !trPath.MatchString(path) || strings.HasPrefix(path, "//") || strings.Contains(path, "..") {
		return nil, ErrUnsupported
	}
	r, e := d.tr.httpClient.Get(d.tr.baseURL + path)
	if e != nil {
		return nil, scrubFritzError(e)
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return nil, fmt.Errorf("router HTTP %d", r.StatusCode)
	}
	return readLimited(r.Body, limit)
}

// CablePlaylist reads only the known FRITZ!OS export on the bound web origin.
func (d *Desktop) CablePlaylist() (string, error) {
	if d.Find("X_AVM-DE_Media").Type == "" {
		return "", ErrUnsupported
	}
	r, e := d.aha.httpClient.Get(d.webURL + "/dvb/m3u/channellist.m3u")
	if e != nil {
		return "", scrubFritzError(e)
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return "", ErrUnsupported
	}
	b, e := readLimited(r.Body, 2<<20)
	return string(b), e
}
func readLimited(r io.Reader, n int64) ([]byte, error) {
	b, e := io.ReadAll(io.LimitReader(r, n+1))
	if int64(len(b)) > n {
		return nil, errors.New("router response too large")
	}
	return b, e
}

// OpenDesktop creates an independent client for an authenticated operator. It
// never changes an integration config or makes the client available to tools.
func OpenDesktop(ctx context.Context, conn Connection) (*Desktop, error) {
	var cfg config.Config
	f := &cfg.FritzBox
	f.Host, f.Port, f.WebPort, f.HTTPS, f.InsecureSkipVerify, f.Username, f.Password = conn.Host, conn.Port, conn.WebPort, conn.HTTPS, conn.InsecureSkipVerify, conn.Username, conn.Password
	if f.Port == 0 {
		f.Port = 49000
	}
	if f.Password == "" || f.Port < 1 || f.Port > 65535 || conn.WebOrigin() == "" {
		return nil, errors.New("invalid connection")
	}
	f.Network.Enabled = true
	f.Network.SubFeatures.Hosts = true
	f.Network.SubFeatures.WakeOnLAN = true
	f.SmartHome.Enabled = true
	c, e := openClient(ctx, cfg)
	if e != nil {
		return nil, e
	}
	d := &Desktop{Client: c}
	for _, client := range []*http.Client{c.tr.httpClient, c.sid.client, c.aha.httpClient} {
		client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	}
	// Device descriptions and some GetInfo actions may be public. Prove login first.
	if _, e = c.sid.SID(); e != nil {
		c.Close()
		return nil, fmt.Errorf("router authentication: %w", scrubFritzError(e))
	}
	if e = d.discover(); e != nil {
		c.Close()
		return nil, e
	}
	d.Info, e = c.GetSystemInfo()
	if e != nil || d.Info.ModelName == "" {
		c.Close()
		return nil, fmt.Errorf("router device information unavailable: %v", e)
	}
	return d, nil
}

func (d *Desktop) discover() error {
	body, e := d.getLocal("/tr64desc.xml", 2<<20)
	if e != nil {
		return e
	}
	var root struct {
		Device trDevice `xml:"device"`
	}
	if e = xml.Unmarshal(body, &root); e != nil {
		return e
	}
	wanted := " DeviceInfo DeviceConfig Hosts WLANConfiguration WANIPConnection WANPPPConnection WANCommonInterfaceConfig WANDSLInterfaceConfig X_AVM-DE_OnTel X_AVM-DE_TAM X_VoIP X_AVM-DE_Media X_AVM-DE_Storage X_AVM-DE_UPnP X_AVM-DE_Homeauto LANHostConfigManagement X_AVM-DE_MyFritz X_AVM-DE_RemoteAccess X_AVM-DE_AppSetup UserInterface X_AVM-DE_Dect "
	seen := map[string]bool{}
	var walk func(trDevice)
	walk = func(dev trDevice) {
		for _, s := range dev.Services {
			if len(d.Services) >= 48 || s.Kind() == "" || !strings.Contains(wanted, " "+s.Kind()+" ") || seen[s.Type] || !strings.HasPrefix(s.Control, "/upnp/control/") || !trPath.MatchString(s.Control) || strings.Contains(s.Control, "..") {
				continue
			}
			seen[s.Type] = true
			d.Services = append(d.Services, s)
		}
		for _, nested := range dev.Devices {
			walk(nested)
		}
	}
	walk(root.Device)
	if len(d.Services) == 0 {
		return ErrUnsupported
	}
	var wg sync.WaitGroup
	sem := make(chan struct{}, 4)
	for i := range d.Services {
		s := &d.Services[i]
		sem <- struct{}{}
		wg.Add(1)
		go func() {
			defer func() { <-sem; wg.Done() }()
			data, err := d.getLocal(s.Description, 1<<20)
			if err != nil {
				return
			}
			var spec struct {
				Names []string `xml:"actionList>action>name"`
			}
			if xml.Unmarshal(data, &spec) != nil {
				return
			}
			s.Actions = make(map[string]bool)
			for _, n := range spec.Names {
				s.Actions[n] = true
			}
		}()
	}
	wg.Wait()
	d.directory = map[string]Service{}
	for _, s := range d.Services {
		d.directory[s.Type] = s
	}
	return nil
}

// Export URLs are router-generated, never supplied by a browser.
func (d *Desktop) export(raw, expected string) ([]byte, error) {
	u, e := url.Parse(raw)
	if e != nil || u.Path != expected || u.User != nil || u.Fragment != "" {
		return nil, ErrUnsupported
	}
	u.Scheme = ""
	u.Host = ""
	r, e := d.tr.httpClient.Get(d.tr.baseURL + u.RequestURI())
	if e != nil {
		return nil, scrubFritzError(e)
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return nil, ErrUnsupported
	}
	return readLimited(r.Body, 4<<20)
}
