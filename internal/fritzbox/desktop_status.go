package fritzbox

import (
	"encoding/json"
	"encoding/xml"
	"errors"
	"strconv"
	"strings"
)

type Radio struct {
	Channels                                  []string
	ID, Name, Channel, Band, Kind, Encryption string
	Enabled, Switchable, Editable             bool
}

func (d *Desktop) radio(s Service) (Radio, error) {
	return d.readRadio(s, true)
}

func (d *Desktop) readRadio(s Service, withChannels bool) (Radio, error) {
	a, e := d.act(s, "GetInfo", nil)
	if e != nil {
		return Radio{}, e
	}
	ext, _ := d.act(s, "X_AVM-DE_GetWLANExtInfo", nil)
	kind := strings.ToLower(ext["NewX_AVM-DE_APType"])
	enabled := a["NewEnable"]
	if enabled == "" {
		enabled = ext["NewX_AVM-DE_APEnabled"]
	}
	known := (kind == "guest" || kind == "normal") && (enabled == "1" || enabled == "0")
	r := Radio{ID: s.Type, Name: a["NewSSID"], Enabled: enabled == "1", Channel: a["NewChannel"], Band: ext["NewX_AVM-DE_FrequencyBand"], Kind: kind, Encryption: a["NewBeaconType"], Switchable: known && s.Has("SetEnable"), Editable: known && s.Has("SetSSID")}
	if !withChannels {
		return Radio{Kind: kind, Enabled: r.Enabled}, nil
	}
	if v, err := d.act(s, "GetChannelInfo", nil); err == nil {
		r.Channel = v["NewChannel"]
		if band := v["NewX_AVM-DE_FrequencyBand"]; band != "" {
			r.Band = band
		}
		if known && kind == "normal" && s.Has("SetChannel") {
			// Only offer individual channels advertised by this radio. A numeric
			// range alone cannot establish regulatory or radar restrictions.
			for _, ch := range strings.Split(v["NewPossibleChannels"], ",") {
				n, err := strconv.Atoi(strings.TrimSpace(ch))
				if err == nil && n > 0 && n <= 233 && len(r.Channels) < 233 {
					r.Channels = append(r.Channels, strconv.Itoa(n))
				}
			}
		}
	}
	return r, nil
}

type fieldMap = map[string]any

func reason(err error) string {
	switch {
	case err == nil:
		return ""
	case errors.Is(err, ErrUnsupported):
		return "unsupported"
	case strings.Contains(err.Error(), "401") || strings.Contains(err.Error(), "403") || strings.Contains(err.Error(), "606"):
		return "forbidden"
	default:
		return "unavailable"
	}
}

// Section returns a presentation model. It never forwards an unfiltered SOAP result.
func (d *Desktop) Section(name string) (fieldMap, error) {
	return d.section(name, false)
}

// Overview returns only the status needed by the start page. Keep expensive
// configuration and device detail reads on their respective pages.
func (d *Desktop) Overview(name string) (fieldMap, error) {
	switch name {
	case "internet", "network", "wlan":
		return d.section(name, true)
	default:
		return nil, ErrUnsupported
	}
}

func (d *Desktop) section(name string, overview bool) (fieldMap, error) {
	out := fieldMap{}
	failures := map[string]string{}
	put := func(key string, value any, err error) {
		if err != nil {
			failures[key] = reason(err)
		} else {
			out[key] = value
		}
	}
	read := func(kind, action string, keys ...string) {
		s := d.Find(kind)
		row, e := d.act(s, action, nil)
		if e != nil {
			failures[kind] = reason(e)
			return
		}
		for _, key := range keys {
			if v, ok := row["New"+key]; ok {
				out[key] = v
			}
		}
	}
	switch name {
	case "capabilities":
		caps := map[string]map[string]bool{}
		for _, s := range d.Services {
			caps[s.Kind()] = s.Actions
		}
		out["services"] = caps
		out["model"] = d.Info.ModelName
		out["version"] = d.Info.SoftwareVersion
		out["web"] = d.WebURL()
	case "internet":
		status, e := d.wanStatus(!overview)
		put("status", status, e)
		link, e := d.GetWANLinkInfo()
		put("link", link, e)
		monitor, e := d.GetOnlineMonitor()
		put("monitor", monitor, e)
	case "ports":
		rows, e := d.GetPortForwardingList()
		put("ports", rows, e)
	case "wlan":
		var radios []Radio
		for _, s := range d.Services {
			if s.Kind() == "WLANConfiguration" {
				r, e := d.readRadio(s, !overview)
				if e != nil {
					failures[s.Type] = reason(e)
				} else {
					radios = append(radios, r)
				}
			}
		}
		out["radios"] = radios
	case "network":
		rows, e := d.hostList()
		if overview {
			active := 0
			for _, row := range rows {
				if row.Active {
					active++
				}
			}
			put("active_hosts", active, e)
			break
		}
		put("hosts", rows, e)
		mesh, e := d.mesh()
		put("mesh", mesh, e)
		read("LANHostConfigManagement", "GetInfo", "DHCPServerEnable", "MinAddress", "MaxAddress", "SubnetMask", "DNSServers")
	case "calls":
		calls, e := d.GetCallList()
		put("calls", calls, e)
		device, e := d.DialDevice()
		put("device", device, e)
		if d.Find("X_AVM-DE_OnTel").Has("GetNumberOfDeflections") {
			rows, e := d.deflections()
			put("rules", rows, e)
		}
	case "contacts":
		books, e := d.GetPhonebookList()
		if e != nil {
			return nil, e
		}
		contacts := map[int][]PhonebookEntry{}
		for _, id := range books[:min(32, len(books))] {
			items, e := d.GetPhonebookEntries(id)
			if e != nil {
				failures[strconv.Itoa(id)] = reason(e)
			} else {
				contacts[id] = items
			}
		}
		out["books"] = contacts
	case "home":
		if groups, err := d.homeGroups(); err == nil {
			out["groups"] = groups
		}
		devices, e := d.GetSmartHomeDevices()
		put("devices", devices, e)
		templates, e := d.GetSmartHomeTemplates()
		put("templates", templates, e)
	case "storage":
		read("X_AVM-DE_Storage", "GetInfo", "FTPEnable", "FTPStatus", "SMBEnable", "FTPWANEnable", "FTPWANSSLOnly", "FTPWANPort")
		read("X_AVM-DE_UPnP", "GetInfo", "Enable", "Status")
	case "system":
		info, e := d.GetSystemInfo()
		if e != nil {
			return nil, e
		}
		info.Serial = ""
		out["system"] = info
		read("DeviceInfo", "GetDeviceLog", "DeviceLog")
		if d.Find("WANDSLInterfaceConfig").Has("GetInfo") {
			read("WANDSLInterfaceConfig", "GetInfo", "Status", "DownstreamCurrRate", "UpstreamCurrRate", "DownstreamNoiseMargin", "UpstreamNoiseMargin")
		}
	case "tv":
		read("X_AVM-DE_Media", "GetInfo", "DVBCEnabled", "StationSearchStatus", "SearchProgress")
		if _, ok := out["DVBCEnabled"]; !ok {
			read("X_AVM-DE_Media", "GetDVBCEnable", "DVBCEnabled")
		}
		if out["DVBCEnabled"] == "1" {
			read("X_AVM-DE_Media", "GetSearchProgress", "StationSearchStatus", "SearchProgress")
		}
	default:
		return nil, ErrUnsupported
	}
	out["failures"] = failures
	return out, nil
}
func (d *Desktop) hostList() ([]HostEntry, error) {
	s := d.Find("Hosts")
	if s.Has("X_AVM-DE_GetHostListPath") {
		v, e := d.act(s, "X_AVM-DE_GetHostListPath", nil)
		if e == nil {
			data, e := d.export(v["NewX_AVM-DE_HostListPath"], "/hosts.lua")
			var list struct {
				Items []struct{ MACAddress, IPAddress, HostName, Active, InterfaceType string } `xml:"Item"`
			}
			if e == nil && xml.Unmarshal(data, &list) == nil && len(list.Items) > 0 {
				hosts := make([]HostEntry, 0, len(list.Items))
				for _, h := range list.Items {
					hosts = append(hosts, HostEntry{MACAddress: h.MACAddress, IPAddress: h.IPAddress, Name: h.HostName, Active: h.Active == "1", Interface: h.InterfaceType})
				}
				return hosts, nil
			}
		}
	}
	return d.GetHostList()
}

type MeshNode struct {
	Name       string `json:"device_name"`
	Role       string `json:"mesh_role"`
	Model      string `json:"device_model"`
	Interfaces []struct {
		Type  string `json:"type"`
		UID   string `json:"uid"`
		Links []struct {
			Peer   string `json:"node_interface_2_uid"`
			Source string `json:"node_interface_1_uid"`
		} `json:"node_links"`
	} `json:"node_interfaces"`
}

func (d *Desktop) mesh() ([]MeshNode, error) {
	r, e := d.act(d.Find("Hosts"), "X_AVM-DE_GetMeshListPath", nil)
	if e != nil {
		return nil, e
	}
	b, e := d.export(r["NewX_AVM-DE_MeshListPath"], "/meshlist.lua")
	if e != nil {
		return nil, e
	}
	var list struct {
		Nodes []MeshNode `json:"nodes"`
	}
	e = json.Unmarshal(b, &list)
	return list.Nodes, e
}
