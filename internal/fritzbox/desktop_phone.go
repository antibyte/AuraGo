package fritzbox

import (
	"encoding/xml"
	"slices"
	"strconv"
	"strings"
)

// Keep the editable projection separate from the complete contact. Edits use
// a fresh UID lookup so ring tones, multiple numbers and caller images survive.
func (d *Desktop) changeContact(c Change) error {
	s := d.Find("X_AVM-DE_OnTel")
	id := strconv.Itoa(c.Index)
	name := strings.TrimSpace(c.Value)
	if c.Index < 0 || c.Action != "contact-delete" && (len(name) > 128 || name == "" || strings.ContainsAny(name, "\r\n\x00")) {
		return ErrUnsupported
	}
	books, e := d.GetPhonebookList()
	if e != nil || !slices.Contains(books, c.Index) {
		return ErrConflict
	}
	uid := c.Target
	entry := ""
	if c.Action == "contact-add" {
		if !phoneNumber.MatchString(c.Target) {
			return ErrUnsupported
		}
		entry = `<contact><category>0</category><person><realName>` + xmlEscape(name) + `</realName></person><telephony><number type="home">` + c.Target + `</number></telephony></contact>`
	} else {
		if _, e := strconv.ParseUint(uid, 10, 32); e != nil {
			return ErrUnsupported
		}
		params := map[string]string{"NewPhonebookID": id, "NewPhonebookEntryUniqueID": uid}
		v, e := d.act(s, "GetPhonebookEntryUID", params)
		entry = v["NewPhonebookEntryData"]
		var ct contactXML
		if e != nil || xml.Unmarshal([]byte(entry), &ct) != nil || ct.UID != uid {
			return ErrConflict
		}
		var numbers []string
		for _, n := range ct.Telephony.Numbers {
			numbers = append(numbers, n.Value)
		}
		if c.Before != Fingerprint(uid, ct.Person.RealName, strings.Join(numbers, "\n")) {
			return ErrConflict
		}
		if c.Action == "contact-delete" {
			if _, e = d.act(s, "DeletePhonebookEntryUID", params); e != nil {
				return e
			}
		} else {
			prefix, rest, ok := strings.Cut(entry, "<realName>")
			_, suffix, end := strings.Cut(rest, "</realName>")
			if !ok || !end || strings.Count(entry, "<realName>") != 1 {
				return ErrUnsupported
			}
			entry = prefix + "<realName>" + xmlEscape(name) + "</realName>" + suffix
		}
	}
	if c.Action != "contact-delete" {
		v, e := d.act(s, "SetPhonebookEntryUID", map[string]string{"NewPhonebookID": id, "NewPhonebookEntryData": entry})
		if e != nil {
			return e
		}
		got := v["NewPhonebookEntryUniqueID"]
		if got == "" || c.Action == "contact-rename" && got != uid {
			return ErrUncertain
		}
		uid = got
	}
	entries, e := d.GetPhonebookEntries(c.Index)
	if e != nil {
		return ErrUncertain
	}
	for _, item := range entries {
		if item.UID != uid {
			continue
		}
		if c.Action == "contact-delete" || item.Name != name || c.Action == "contact-add" && !slices.Contains(item.Numbers, c.Target) {
			return ErrUncertain
		}
		return nil
	}
	if c.Action == "contact-delete" {
		return nil
	}
	return ErrUncertain
}

type deflection struct {
	Index                              int
	Number, Destination, Mode, Version string
	Enabled                            bool
}

func (d *Desktop) deflection(i int) (deflection, error) {
	v, e := d.act(d.Find("X_AVM-DE_OnTel"), "GetDeflection", map[string]string{"NewDeflectionId": strconv.Itoa(i)})
	if e != nil {
		return deflection{}, e
	}
	if v["NewEnable"] != "0" && v["NewEnable"] != "1" {
		return deflection{}, ErrUnsupported
	}
	return deflection{Index: i, Number: v["NewNumber"], Destination: v["NewDeflectionToNumber"], Mode: v["NewMode"], Enabled: v["NewEnable"] == "1",
		Version: Fingerprint(v["NewType"], v["NewNumber"], v["NewDeflectionToNumber"], v["NewMode"], v["NewOutgoing"], v["NewPhonebookID"])}, nil
}

func (d *Desktop) deflections() ([]deflection, error) {
	res, e := d.act(d.Find("X_AVM-DE_OnTel"), "GetNumberOfDeflections", nil)
	if e != nil {
		return nil, e
	}
	count, e := strconv.Atoi(res["NewNumberOfDeflections"])
	if e != nil || count < 0 || count > 128 {
		return nil, ErrUnsupported
	}
	rows := make([]deflection, 0, count)
	for i := 0; i < count; i++ {
		r, e := d.deflection(i)
		if e != nil {
			return nil, e
		}
		rows = append(rows, r)
	}
	return rows, nil
}

func (d *Desktop) changeDeflection(c Change) error {
	if c.Index < 0 || c.Index >= 128 || c.Value != "1" && c.Value != "0" {
		return ErrUnsupported
	}
	row, e := d.deflection(c.Index)
	if e != nil || row.Version != c.Target || bit(row.Enabled) != c.Before {
		return ErrConflict
	}
	_, e = d.act(d.Find("X_AVM-DE_OnTel"), "SetDeflectionEnable", map[string]string{"NewDeflectionId": strconv.Itoa(c.Index), "NewEnable": c.Value})
	if e != nil {
		return e
	}
	now, e := d.deflection(c.Index)
	if e != nil || now.Version != row.Version || bit(now.Enabled) != c.Value {
		return ErrUncertain
	}
	return nil
}
