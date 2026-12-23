package radar

import (
	"context"
	"encoding/xml"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"

	"github.com/huin/goupnp"
	"github.com/huin/goupnp/httpu"
	"github.com/huin/goupnp/ssdp"
)

const maxUPnPDescBytes = 128 * 1024

// DiscoverUPnP performs SSDP search first and validates every LOCATION URL against
// allowed private LAN ranges before issuing any HTTP GET for device XML metadata.
func DiscoverUPnP(ctx context.Context, timeout time.Duration, allowLoopback bool) map[string]*UPnPInfo {
	if timeout <= 0 {
		timeout = 3 * time.Second
	}
	cctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	out := make(map[string]*UPnPInfo)
	httpuClient, err := httpu.NewHTTPUClient()
	if err != nil {
		return out
	}
	stop := context.AfterFunc(cctx, func() { _ = httpuClient.Close() })
	defer stop()
	defer httpuClient.Close()

	resps, err := ssdp.RawSearch(cctx, httpuClient, "ssdp:all", 2)
	if err != nil {
		return out
	}

	client := newUPnPDescriptionClient()

	seenLocs := make(map[string]struct{})
	for _, resp := range resps {
		if resp == nil {
			continue
		}
		if resp.Body != nil {
			_ = resp.Body.Close()
		}
		if cctx.Err() != nil {
			break
		}
		loc, err := resp.Location()
		if err != nil || loc == nil {
			continue
		}
		// Validate LOCATION strictly BEFORE making any HTTP request to prevent SSRF.
		ipStr, ok := validateSafeUPnPLocation(loc, allowLoopback)
		if !ok {
			continue
		}
		locKey := loc.String()
		if _, dup := seenLocs[locKey]; dup {
			continue
		}
		seenLocs[locKey] = struct{}{}

		root := fetchSafeUPnPRoot(cctx, client, loc)
		if root == nil {
			continue
		}
		dev := root.Device
		info := &UPnPInfo{
			FriendlyName:     sanitizeText(dev.FriendlyName, 128),
			DeviceType:       sanitizeText(shortUPnPType(dev.DeviceType), 64),
			Manufacturer:     sanitizeText(dev.Manufacturer, 96),
			ModelName:        sanitizeText(dev.ModelName, 96),
			ModelDescription: sanitizeText(dev.ModelDescription, 160),
			ModelNumber:      sanitizeText(dev.ModelNumber, 64),
			SerialNumber:     sanitizeText(dev.SerialNumber, 64),
		}
		if dev.PresentationURL.URL.Scheme != "" || dev.PresentationURL.URL.Host != "" {
			pres := &dev.PresentationURL.URL
			if (pres.Scheme == "http" || pres.Scheme == "https") && pres.Hostname() != "" {
				if pAddr, err := netip.ParseAddr(pres.Hostname()); err == nil && IsAllowedTargetAddr(pAddr, allowLoopback) {
					info.PresentationURL = pres.String()
				}
			}
		}
		dev.VisitServices(func(svc *goupnp.Service) {
			st := shortUPnPType(svc.ServiceType)
			if st != "" && len(info.Services) < 20 {
				info.Services = appendUniqueString(info.Services, sanitizeText(st, 64))
			}
		})
		if existing, exists := out[ipStr]; exists {
			if existing.FriendlyName == "" {
				existing.FriendlyName = info.FriendlyName
			}
			if existing.Manufacturer == "" {
				existing.Manufacturer = info.Manufacturer
			}
			if existing.ModelName == "" {
				existing.ModelName = info.ModelName
			}
			for _, s := range info.Services {
				if len(existing.Services) < 20 {
					existing.Services = appendUniqueString(existing.Services, s)
				}
			}
		} else {
			out[ipStr] = info
		}
	}
	return out
}

func newUPnPDescriptionClient() *http.Client {
	return &http.Client{
		Timeout: 1500 * time.Millisecond,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		},
		Transport: &http.Transport{
			DialContext:       (&net.Dialer{Timeout: 1000 * time.Millisecond}).DialContext,
			DisableKeepAlives: true,
		},
	}
}

func fetchSafeUPnPRoot(ctx context.Context, client *http.Client, loc *url.URL) *goupnp.RootDevice {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, loc.String(), nil)
	if err != nil {
		return nil
	}
	req.Header.Set("User-Agent", "AuraGo-Radar/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxUPnPDescBytes))
	if err != nil || len(body) == 0 {
		return nil
	}
	var root goupnp.RootDevice
	if err := xml.Unmarshal(body, &root); err != nil {
		return nil
	}
	root.SetURLBase(loc)
	return &root
}

func validateSafeUPnPLocation(u *url.URL, allowLoopback bool) (string, bool) {
	if u == nil {
		return "", false
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "http" && scheme != "https" {
		return "", false
	}
	// The device chooses this URL, and net/http would send its user info as Basic auth.
	if u.User != nil {
		return "", false
	}
	host := u.Hostname()
	if host == "" {
		return "", false
	}
	addr, err := netip.ParseAddr(host)
	if err != nil {
		return "", false
	}
	addr = addr.Unmap().WithZone("")
	if !IsAllowedTargetAddr(addr, allowLoopback) {
		return "", false
	}
	return addr.String(), true
}

func shortUPnPType(urn string) string {
	parts := strings.Split(urn, ":")
	if len(parts) >= 4 {
		return parts[3]
	}
	return urn
}
