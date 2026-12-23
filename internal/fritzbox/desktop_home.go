package fritzbox

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
)

type homeGroup struct {
	Name    string   `json:"name"`
	Online  bool     `json:"isConnected"`
	Members []string `json:"memberUnitUids"`
}

// Battery-powered actuators may acknowledge the request before reporting
// their updated value. Never replay a command to force immediate readback.
func (d *Desktop) checkHome(c Change, err error) error {
	if err != nil {
		return err
	}
	list, err := d.GetSmartHomeDevices()
	if err != nil {
		return ErrUncertain
	}
	for _, item := range list {
		if item.AIN != c.Target {
			continue
		}
		switch c.Action {
		case "switch":
			if item.SwitchState != nil && bit(*item.SwitchState) == c.Value {
				return nil
			}
		case "heat":
			n, _ := strconv.ParseFloat(c.Value, 64)
			if item.SetTemp != nil && *item.SetTemp == n {
				return nil
			}
		case "brightness":
			if item.LampBrightness != nil && strconv.Itoa(*item.LampBrightness) == c.Value {
				return nil
			}
		}
	}
	return ErrPending
}

// Only expose the group summary. The full overview also contains automation
// parameters and destinations unrelated to this desktop view.
func (d *Desktop) homeGroups() ([]homeGroup, error) {
	parts := strings.Split(d.Info.SoftwareVersion, ".")
	if len(parts) < 2 {
		return nil, ErrUnsupported
	}
	major, _ := strconv.Atoi(parts[len(parts)-2])
	minor, _ := strconv.Atoi(parts[len(parts)-1])
	if major < 8 || major == 8 && minor < 50 {
		return nil, ErrUnsupported
	}
	sid, e := d.sid.SID()
	if e != nil {
		return nil, e
	}
	req, e := http.NewRequest(http.MethodGet, d.webURL+"/api/v0/smarthome/overview/groups", nil)
	if e != nil {
		return nil, ErrUnsupported
	}
	req.Header.Set("Authorization", "AVM-SID "+sid)
	req.Header.Set("Accept", "application/json")
	resp, e := d.aha.httpClient.Do(req)
	if e != nil {
		return nil, scrubFritzError(e)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, ErrUnsupported
	}
	b, e := readLimited(resp.Body, 1<<20)
	if e != nil {
		return nil, e
	}
	var groups []homeGroup
	if e = json.Unmarshal(b, &groups); e != nil {
		return nil, ErrUnsupported
	}
	return groups, nil
}
