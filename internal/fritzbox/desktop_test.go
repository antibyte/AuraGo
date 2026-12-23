package fritzbox

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestFritzDeluxeSmartHome(t *testing.T) {
	var attempts atomic.Int32
	client, _ := newTestAHAClient(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v0/smarthome/overview/groups" {
			if !strings.HasPrefix(r.Header.Get("Authorization"), "AVM-SID ") || r.URL.RawQuery != "" {
				t.Error("wrong group authorization")
			}
			fmt.Fprint(w, `[{"name":"Room","isConnected":true,"memberUnitUids":["unit"]}]`)
			return
		}
		switch r.URL.Query().Get("switchcmd") {
		case "getdevicelistinfos":
			fmt.Fprint(w, `<devicelist><device identifier="thermostat"><present>1</present><hkr><tist>41</tist><tsoll>44</tsoll></hkr><temperature><celsius>205</celsius></temperature></device><device identifier="light"><present>1</present><simpleonoff><state>0</state></simpleonoff><powermeter><power>900</power><energy>55</energy></powermeter></device></devicelist>`)
		case "setsimpleonoff":
			if r.URL.Query().Get("ain") != "light" || r.URL.Query().Get("onoff") != "1" {
				t.Error("wrong actuator")
			}
			attempts.Add(1)
			fmt.Fprint(w, "1")
		default:
			t.Error("unexpected smart home request")
		}
	})
	client.webURL, client.sid, client.directory = client.aha.baseURL, client.aha.sid, map[string]Service{}
	d := &Desktop{Client: client, Info: &SystemInfo{SoftwareVersion: "123.08.50"}}
	groups, e := d.homeGroups()
	if e != nil || len(groups) != 1 || groups[0].Name != "Room" {
		t.Fatal("missing group")
	}
	list, e := d.GetSmartHomeDevices()
	if e != nil || len(list) != 2 || !list[0].Present || *list[0].SetTemp != 22 || *list[0].ActualTemp != 20.5 || *list[0].Temperature != 20.5 || *list[1].EnergyWh != 55 {
		t.Fatal("invalid AHA units")
	}
	if e = d.Change(Change{Action: "switch", Target: "light", Value: "1", Before: "0"}); e != ErrPending || attempts.Load() != 1 {
		t.Fatalf("unconfirmed change %v", e)
	}
	if e = d.Change(Change{Action: "heat", Target: "thermostat", Value: "20", Before: "17"}); e != ErrConflict {
		t.Fatal("stale temperature accepted")
	}
}

func TestFritzDeluxePhonebookByUID(t *testing.T) {
	var changed atomic.Bool
	entry := func() string {
		name := "Test"
		if changed.Load() {
			name = "Ada &amp; Bob"
		}
		return "<contact><person><realName>" + name + "</realName><imageURL>photo</imageURL></person><telephony><number>0123</number></telephony><uniqueid>21</uniqueid></contact>"
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/phonebook.lua" {
			fmt.Fprint(w, "<phonebooks><phonebook>"+entry()+"</phonebook></phonebooks>")
			return
		}
		_, act, _ := strings.Cut(strings.Trim(r.Header.Get("SoapAction"), "\""), "#")
		var value string
		switch act {
		case "GetPhonebookList":
			value = "<NewPhonebookList>3</NewPhonebookList>"
		case "GetPhonebook":
			value = "<NewPhonebookURL>/phonebook.lua</NewPhonebookURL>"
		case "GetPhonebookEntryUID":
			value = "<NewPhonebookEntryData>" + xmlEscape(entry()) + "</NewPhonebookEntryData>"
		case "SetPhonebookEntryUID":
			b, _ := io.ReadAll(r.Body)
			if changed.Swap(true) || !strings.Contains(string(b), xmlEscape(entry())) {
				t.Error("replayed edit or lost contact fields")
			}
			value = "<NewPhonebookEntryUniqueID>21</NewPhonebookEntryUniqueID>"
		default:
			t.Error("unexpected phone operation")
		}
		fmt.Fprintf(w, "<Envelope><Body><%sResponse>%s</%sResponse></Body></Envelope>", act, value, act)
	}))
	defer server.Close()
	s := Service{Type: svcOnTel, Control: ctlOnTel, Actions: map[string]bool{"GetPhonebookList": true, "GetPhonebook": true, "GetPhonebookEntryUID": true, "SetPhonebookEntryUID": true}}
	d := &Desktop{Client: &Client{directory: map[string]Service{svcOnTel: s}, tr: &TR064Client{baseURL: server.URL, httpClient: server.Client()}, webURL: server.URL}, Services: []Service{s}}
	input := Change{Action: "contact-rename", Index: 3, Target: "21", Value: "Ada & Bob", Before: Fingerprint("21", "Test", "0123")}
	if e := d.Change(input); e != nil {
		t.Fatal(e)
	}
	if e := d.Change(input); e != ErrConflict {
		t.Fatal("stale contact accepted")
	}
}
