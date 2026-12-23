package fritzbox

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/xml"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
)

type Mailbox struct {
	Index    int    `xml:"Index"`
	Name     string `xml:"Name"`
	Display  string `xml:"Display" json:"-"`
	Enable   string `xml:"Enable" json:"-"`
	Active   bool
	Messages []Message
	Error    string
}
type Message struct {
	ID, Name, Number, Date, Duration string
	Read                             bool
	State, Text                      string
	entry                            TAMEntry
}

func Fingerprint(input ...string) string {
	h := sha256.Sum256([]byte(strings.Join(input, "\x00")))
	return hex.EncodeToString(h[:16])
}
func (d *Desktop) Mailboxes() ([]Mailbox, error) {
	s := d.Find("X_AVM-DE_TAM")
	var list struct {
		Items []Mailbox `xml:"Item"`
	}
	if s.Has("GetList") {
		res, e := d.act(s, "GetList", nil)
		if e != nil {
			return nil, e
		}
		if e = xml.Unmarshal([]byte(res["NewTAMList"]), &list); e != nil {
			return nil, e
		}
	} else if s.Has("GetInfo") {
		for i := 0; i < 5; i++ {
			v, e := d.act(s, "GetInfo", map[string]string{"NewIndex": strconv.Itoa(i)})
			if e != nil {
				if i == 0 {
					return nil, e
				}
				continue
			}
			if v["NewDisplay"] != "0" && (v["NewName"] != "" || v["NewEnable"] == "1") {
				list.Items = append(list.Items, Mailbox{Index: i, Name: v["NewName"], Enable: v["NewEnable"]})
			}
		}
	} else {
		return nil, ErrUnsupported
	}
	out := []Mailbox{}
	seen := map[int]bool{}
	for _, box := range list.Items {
		if box.Display == "0" || box.Index < 0 || box.Index > 31 || seen[box.Index] {
			continue
		}
		seen[box.Index] = true
		box.Active = box.Enable == "1"
		var e error
		box.Messages, e = d.messages(box.Index)
		if e != nil {
			box.Error = "unavailable"
		}
		out = append(out, box)
	}
	return out, nil
}
func (d *Desktop) messages(index int) ([]Message, error) {
	entries, e := d.GetTAMList(index)
	if e != nil {
		return nil, e
	}
	msgs := make([]Message, 0, len(entries))
	ids := map[string]bool{}
	positions := map[int]bool{}
	for _, m := range entries {
		path := ""
		if u, err := url.Parse(m.Path); err == nil {
			path = u.Path + "|" + u.Query().Get("path")
		}
		id := Fingerprint(d.Identity(), strconv.Itoa(index), path, m.Date, m.Number, m.Duration)
		// Neither the mutable list index nor a temporary SID is a message identifier.
		if ids[id] || positions[m.Index] {
			return nil, ErrConflict
		}
		ids[id] = true
		positions[m.Index] = true
		msgs = append(msgs, Message{ID: id, Name: m.Name, Number: m.Number, Date: m.Date, Duration: m.Duration, Read: m.Read, entry: m})
	}
	return msgs, nil
}
func (d *Desktop) message(index int, id string) (Message, error) {
	if index < 0 || index > 31 || len(id) != 32 {
		return Message{}, ErrConflict
	}
	msgs, e := d.messages(index)
	if e != nil {
		return Message{}, e
	}
	for _, m := range msgs {
		if m.ID == id {
			return m, nil
		}
	}
	return Message{}, ErrConflict
}

func (d *Desktop) ChangeMessage(index int, id string, remove, read bool) error {
	m, e := d.message(index, id)
	if e != nil {
		return e
	}
	args := map[string]string{"NewIndex": strconv.Itoa(index), "NewMessageIndex": strconv.Itoa(m.entry.Index)}
	action := "DeleteMessage"
	if !remove {
		action = "MarkMessage"
		args["NewMarkedAsRead"] = bit(read)
	}
	_, e = d.act(d.Find("X_AVM-DE_TAM"), action, args)
	if e != nil {
		return e
	}
	list, e := d.messages(index)
	if e != nil {
		return e
	}
	for _, after := range list {
		if after.ID == id {
			if remove || after.Read != read {
				return ErrUncertain
			}
			return nil
		}
	}
	if !remove {
		return ErrUncertain
	}
	return nil
}

// Audio retrieves the current matching entry directly. Never re-resolve by a
// stale position, forward an arbitrary browser URL or persist a temporary WAV.
func (d *Desktop) Audio(index int, id string) ([]byte, error) {
	m, e := d.message(index, id)
	if e != nil {
		return nil, e
	}
	u, e := url.Parse(m.entry.Path)
	if e != nil || u.User != nil {
		return nil, ErrUnsupported
	}
	if !strings.HasPrefix(u.Path, "/data/tam/rec/") && u.Path != "/download.lua" {
		return nil, ErrUnsupported
	}
	if strings.Contains(u.Path, "..") {
		return nil, ErrUnsupported
	}
	q := u.Query()
	if p := q.Get("path"); u.Path == "/download.lua" && (!strings.HasPrefix(p, "/data/tam/rec/") || strings.Contains(p, "..") || len(q["path"]) != 1) {
		return nil, ErrUnsupported
	}
	u.RawQuery = ""
	if u.Path == "/download.lua" {
		u.RawQuery = url.Values{"path": {q.Get("path")}}.Encode()
	}
	path := u.RequestURI()
	candidates := tamAudioURLCandidates(d.webURL+path, d.tr.baseURL+path)
	if strings.HasPrefix(u.Path, "/data/tam/") {
		dl := "/download.lua?path=" + u.Path
		candidates = append(candidates, tamAudioURLCandidates(d.webURL+dl, d.tr.baseURL+dl)...)
	}
	recording := func(r *http.Response, err error) []byte {
		if err != nil {
			return nil
		}
		defer r.Body.Close()
		var data []byte
		if r.StatusCode == http.StatusOK {
			data, err = readLimited(r.Body, 25<<20)
		}
		if err == nil && len(data) > 12 && string(data[:4]) == "RIFF" && string(data[8:12]) == "WAVE" {
			return data
		}
		return nil
	}
	for _, raw := range candidates {
		if data := recording(d.sid.GetWithSID(raw)); data != nil {
			return data, nil
		}
		if strings.HasPrefix(raw, d.tr.baseURL+"/data/tam/rec/") {
			if data := recording(d.tr.httpClient.Get(raw)); data != nil {
				return data, nil
			}
		}
	}
	return nil, errors.New("recording unavailable")
}

var phoneNumber = regexp.MustCompile(`^\+?[0-9]{2,30}$`)

func (d *Desktop) DialDevice() (string, error) {
	r, e := d.act(d.Find("X_VoIP"), "X_AVM-DE_DialGetConfig", nil)
	return r["NewX_AVM-DE_PhoneName"], e
}
func (d *Desktop) Dial(number, device string) error {
	if !phoneNumber.MatchString(number) || device == "" {
		return ErrUnsupported
	}
	actual, e := d.DialDevice()
	if e != nil || actual != device {
		return ErrConflict
	}
	_, e = d.act(d.Find("X_VoIP"), "X_AVM-DE_DialNumber", map[string]string{"NewX_AVM-DE_PhoneNumber": number})
	return e
}
