package fritzbox

import (
	"errors"
	"math"
	"net"
	"slices"
	"strconv"
	"strings"
)

var ErrUncertain = errors.New("router operation unconfirmed")

func bit(v bool) string {
	if v {
		return "1"
	}
	return "0"
}

type Change struct {
	Action, Target, Value, Before string
	Index                         int
	Port                          PortForwardEntry
}

func (d *Desktop) Change(c Change) error {
	call := func(kind, action string, args map[string]string) error {
		_, e := d.act(d.Find(kind), action, args)
		return e
	}
	binary := c.Value == "1" || c.Value == "0"
	switch c.Action {
	case "contact-add", "contact-rename", "contact-delete":
		return d.changeContact(c)
	case "deflection":
		return d.changeDeflection(c)
	case "wifi", "ssid", "channel":
		s := d.directory[c.Target]
		if s.Kind() != "WLANConfiguration" {
			return ErrUnsupported
		}
		r, e := d.radio(s)
		if e != nil {
			return e
		}
		if c.Action == "channel" {
			if !slices.Contains(r.Channels, c.Value) || r.Channel != c.Before {
				return ErrConflict
			}
			_, e = d.act(s, "SetChannel", map[string]string{"NewChannel": c.Value})
		} else if c.Action == "wifi" {
			if !binary || !r.Switchable || bit(r.Enabled) != c.Before {
				return ErrConflict
			}
			_, e = d.act(s, "SetEnable", map[string]string{"NewEnable": c.Value})
		} else {
			if !r.Editable || r.Name != c.Before || len(c.Value) > 32 || strings.TrimSpace(c.Value) == "" {
				return ErrConflict
			}
			_, e = d.act(s, "SetSSID", map[string]string{"NewSSID": c.Value})
		}
		if e != nil {
			return e
		}
		updated, e := d.radio(s)
		if e != nil || c.Action == "wifi" && bit(updated.Enabled) != c.Value || c.Action == "ssid" && updated.Name != c.Value || c.Action == "channel" && updated.Channel != c.Value {
			return ErrUncertain
		}
		return nil
	case "mailbox":
		if !binary || c.Index < 0 || c.Index > 31 {
			return ErrUnsupported
		}
		idx := strconv.Itoa(c.Index)
		s := d.Find("X_AVM-DE_TAM")
		old, e := d.act(s, "GetInfo", map[string]string{"NewIndex": idx})
		if e != nil || old["NewEnable"] != c.Before {
			return ErrConflict
		}
		if e = call(s.Kind(), "SetEnable", map[string]string{"NewIndex": idx, "NewEnable": c.Value}); e != nil {
			return e
		}
		now, e := d.act(s, "GetInfo", map[string]string{"NewIndex": idx})
		if e != nil || now["NewEnable"] != c.Value {
			return ErrUncertain
		}
		return nil
	case "read", "delete":
		if c.Action == "read" && !binary {
			return ErrUnsupported
		}
		return d.ChangeMessage(c.Index, c.Target, c.Action == "delete", c.Value == "1")
	case "dial":
		return d.Dial(c.Value, c.Target)
	case "hangup":
		return call("X_VoIP", "X_AVM-DE_DialHangup", nil)
	case "rename", "wake":
		rows, e := d.hostList()
		if e != nil {
			return e
		}
		for _, h := range rows {
			if h.MACAddress != c.Target || c.Target == "" {
				continue
			}
			if c.Action == "wake" {
				return d.WakeOnLAN(h.MACAddress)
			}
			if h.Name != c.Before || len(c.Value) > 63 || strings.TrimSpace(c.Value) == "" {
				return ErrConflict
			}
			if e = call("Hosts", "X_AVM-DE_SetFriendlyNameByMAC", map[string]string{"NewMACAddress": c.Target, "NewX_AVM-DE_FriendlyName": c.Value}); e != nil {
				return e
			}
			updated, e := d.hostList()
			if e == nil {
				for _, host := range updated {
					if host.MACAddress == c.Target && host.Name == c.Value {
						return nil
					}
				}
			}
			return ErrUncertain
		}
		return ErrConflict
	case "port-add", "port-remove":
		p := c.Port
		if ValidatePortForwardEntry(p) != nil || !net.ParseIP(p.InternalClient).IsPrivate() || len(p.Description) > 80 {
			return ErrUnsupported
		}
		rows, e := d.GetPortForwardingList()
		if e != nil {
			return e
		}
		found := false
		for _, row := range rows {
			if row.Protocol != p.Protocol || row.ExternalPort != p.ExternalPort || row.RemoteHost != p.RemoteHost {
				continue
			}
			if found || row != p || c.Action != "port-remove" {
				return ErrConflict
			}
			found = true
		}
		if found {
			e = d.DeletePortForwarding(p.RemoteHost, p.ExternalPort, p.Protocol)
		} else if c.Action == "port-add" && p.RemoteHost == "" && (p.Protocol == "TCP" || p.Protocol == "UDP") {
			p.Enabled = true
			e = d.AddPortForwarding(p)
		} else {
			return ErrConflict
		}
		if e != nil {
			return e
		}
		after, e := d.GetPortForwardingList()
		if e != nil {
			return ErrUncertain
		}
		for _, row := range after {
			if row.Protocol == p.Protocol && row.ExternalPort == p.ExternalPort && row.RemoteHost == p.RemoteHost {
				if found || row != p {
					return ErrUncertain
				}
				return nil
			}
		}
		if !found {
			return ErrUncertain
		}
		return nil
	case "template":
		list, e := d.GetSmartHomeTemplates()
		if e != nil {
			return e
		}
		for _, t := range list {
			if c.Target == t.ID {
				return d.ApplySmartHomeTemplate(t.ID)
			}
		}
	case "switch", "heat", "brightness":
		list, e := d.GetSmartHomeDevices()
		if e != nil {
			return e
		}
		for _, dev := range list {
			if c.Target != dev.AIN || !dev.Present {
				continue
			}
			if c.Action == "switch" && binary && dev.SwitchState != nil && bit(*dev.SwitchState) == c.Before {
				if dev.simpleSwitch {
					_, e = d.AHA(dev.AIN, "setsimpleonoff", map[string]string{"onoff": c.Value})
				} else {
					e = d.SetSwitch(dev.AIN, c.Value == "1")
				}
				return d.checkHome(c, e)
			}
			n, e := strconv.ParseFloat(c.Value, 64)
			if e != nil || math.IsNaN(n) || math.IsInf(n, 0) {
				return ErrUnsupported
			}
			if c.Action == "heat" && dev.SetTemp != nil && n >= 8 && n <= 28 && math.Mod(n, 0.5) == 0 {
				if c.Before != strconv.FormatFloat(*dev.SetTemp, 'f', -1, 64) {
					return ErrConflict
				}
				return d.checkHome(c, d.SetHeatingTarget(dev.AIN, n))
			}
			if c.Action == "brightness" && dev.LampBrightness != nil && n >= 0 && n <= 100 {
				if c.Before != strconv.Itoa(*dev.LampBrightness) || n != math.Trunc(n) {
					return ErrConflict
				}
				return d.checkHome(c, d.SetLampBrightness(dev.AIN, int(n)))
			}
		}
	case "smb", "ftp", "dvbc":
		if !binary {
			return ErrUnsupported
		}
		kind, field, action := "X_AVM-DE_Storage", "NewSMBEnable", "SetSMBServer"
		if c.Action == "ftp" {
			field, action = "NewFTPEnable", "SetFTPServer"
		}
		if c.Action == "dvbc" {
			kind, field, action = "X_AVM-DE_Media", "NewDVBCEnabled", "SetDVBCEnable"
		}
		get := func() (map[string]string, error) {
			v, e := d.act(d.Find(kind), "GetInfo", nil)
			if c.Action == "dvbc" && v[field] == "" {
				return d.act(d.Find(kind), "GetDVBCEnable", nil)
			}
			return v, e
		}
		r, e := get()
		if e != nil || r[field] == "" || r[field] != c.Before {
			return ErrConflict
		}
		if e = call(kind, action, map[string]string{field: c.Value}); e != nil {
			return e
		}
		after, e := get()
		if e != nil || after[field] != c.Value {
			return ErrUncertain
		}
		return nil
	case "scan":
		if c.Value != "start" && c.Value != "stop" {
			return ErrUnsupported
		}
		return call("X_AVM-DE_Media", "StationSearch", map[string]string{"NewStationSearchMode": c.Value})
	case "reboot":
		return call("DeviceConfig", "Reboot", nil)
	}
	return ErrUnsupported
}
