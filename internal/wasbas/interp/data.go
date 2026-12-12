package interp

import (
	"bytes"
	"encoding/json"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"aurago/internal/wasbas/host"
)

const maxDocument = 1 << 20
const maxDepth = 64

// A headless run never starts network I/O. Zero is the offline handle.
func (it *interp) dataCall(idx int, args []any) []any {
	text := func(i int) string { return host.UTF8(argU16(args, i)) }
	str := func(s string) []any { return []any{it.newStr(host.UTF16(s))} }
	flag := func(ok bool) []any {
		if ok {
			return resI32(1)
		}
		return resI32(0)
	}
	switch idx {
	case host.IdxNetState:
		if argI32(args, 0) == 0 {
			return str("offline")
		}
		return str("closed")
	case host.IdxNetError:
		if argI32(args, 0) == 0 {
			return str("Network unavailable")
		}
		return str("")
	case host.IdxHttpHeader, host.IdxHttpBody, host.IdxSocketReceive:
		return str("")
	case host.IdxUrlEncode:
		return str(strings.ReplaceAll(url.QueryEscape(text(0)), "+", "%20"))
	case host.IdxUrlDecode:
		s, err := url.PathUnescape(text(0))
		if err != nil || !utf8.ValidString(s) {
			return str("")
		}
		return str(s)
	case host.IdxJsonQuote:
		return str(jsonText(text(0), false))
	case host.IdxXmlEscape:
		return str(xmlEscape(text(0)))
	}
	if idx >= host.IdxHttpGet {
		return resI32(0)
	}
	if idx >= host.IdxXmlValid {
		root := parseXML(text(0))
		switch idx {
		case host.IdxXmlValid:
			return flag(root != nil)
		case host.IdxXmlError:
			if root == nil {
				return str("Invalid XML")
			}
			return str("")
		}
		node := root.find(text(1))
		if idx == host.IdxXmlCount {
			return resI32(int32(len(node.children())))
		}
		if node == nil {
			return str("")
		}
		switch idx {
		case host.IdxXmlName:
			return str(node.name)
		case host.IdxXmlText:
			return str(node.serialize(true))
		case host.IdxXmlAttr:
			return str(node.attrs[text(2)])
		case host.IdxXmlChild:
			children, i := node.children(), int(argI32(args, 2))
			if i < 0 || i >= len(children) {
				return str("")
			}
			return str(children[i].serialize(false))
		case host.IdxXmlGet:
			return str(node.serialize(false))
		case host.IdxXmlSetText:
			if !xmlChars(text(2)) {
				return str("")
			}
			node.content = []*xmlNode{{text: text(2)}}
		case host.IdxXmlSetAttr:
			if !xmlName.MatchString(text(2)) || !xmlChars(text(3)) {
				return str("")
			}
			node.attrs[text(2)] = text(3)
		}
		return str(root.serialize(false))
	}

	root, valid := parseJSON(text(0))
	switch idx {
	case host.IdxJsonValid:
		return flag(valid)
	case host.IdxJsonError:
		if !valid {
			return str("Invalid JSON")
		}
		return str("")
	case host.IdxJsonPretty, host.IdxJsonCompact:
		if !valid {
			return str("")
		}
		return str(jsonText(root, idx == host.IdxJsonPretty))
	}
	parts, ok := jsonPointer(text(1))
	value, found := jsonLookup(root, parts)
	found = found && ok && valid
	switch idx {
	case host.IdxJsonHas:
		return flag(found)
	case host.IdxJsonCount:
		if found {
			switch v := value.(type) {
			case []any:
				return resI32(int32(len(v)))
			case map[string]any:
				return resI32(int32(len(v)))
			}
		}
		return resI32(0)
	case host.IdxJsonSet, host.IdxJsonRemove:
		if !valid || !ok {
			return str("")
		}
		var replacement any
		remove := idx == host.IdxJsonRemove
		if !remove {
			replacement, ok = parseJSON(text(2))
			if !ok {
				return str("")
			}
		}
		if root, ok = jsonEdit(root, parts, replacement, remove); !ok || !jsonDepth(root, 0) {
			return str("")
		}
		return str(jsonText(root, false))
	}
	if !found {
		return str("")
	}
	switch idx {
	case host.IdxJsonType:
		switch value.(type) {
		case map[string]any:
			return str("object")
		case []any:
			return str("array")
		case string:
			return str("string")
		case float64:
			return str("number")
		case bool:
			return str("boolean")
		}
		return str("null")
	case host.IdxJsonKey:
		if obj, ok := value.(map[string]any); ok {
			keys := sortedKeys(obj)
			i := int(argI32(args, 2))
			if i >= 0 && i < len(keys) {
				return str(keys[i])
			}
		}
		return str("")
	case host.IdxJsonGet:
		if s, ok := value.(string); ok {
			return str(s)
		}
	}
	return str(jsonText(value, false))
}

func sortedKeys[V any](obj map[string]V) []string {
	keys := make([]string, 0, len(obj))
	for k := range obj {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}

func jsonText(v any, pretty bool) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if pretty {
		enc.SetIndent("", "  ")
	}
	if enc.Encode(v) != nil {
		return ""
	}
	return strings.TrimSuffix(buf.String(), "\n")
}

func jsonDepth(v any, d int) bool {
	if d > maxDepth {
		return false
	}
	switch a := v.(type) {
	case map[string]any:
		for _, c := range a {
			if !jsonDepth(c, d+1) {
				return false
			}
		}
	case []any:
		for _, c := range a {
			if !jsonDepth(c, d+1) {
				return false
			}
		}
	}
	return true
}

func parseJSON(s string) (any, bool) {
	var v any
	if len(s) > maxDocument || json.Unmarshal([]byte(s), &v) != nil || !jsonDepth(v, 0) {
		return nil, false
	}
	return v, true
}

func jsonPointer(s string) ([]string, bool) {
	if s == "" {
		return nil, true
	}
	if s[0] != '/' || strings.Count(s, "/") > maxDepth {
		return nil, false
	}
	parts := strings.Split(s[1:], "/")
	for i, v := range parts {
		for j := 0; j < len(v); j++ {
			if v[j] == '~' && (j+1 == len(v) || v[j+1] != '0' && v[j+1] != '1') {
				return nil, false
			}
		}
		parts[i] = strings.ReplaceAll(strings.ReplaceAll(v, "~1", "/"), "~0", "~")
	}
	return parts, true
}

func jsonIndex(key string, n int) (int, bool) {
	i, err := strconv.Atoi(key)
	return i, err == nil && i >= 0 && i < n && strconv.Itoa(i) == key
}

func jsonLookup(v any, parts []string) (any, bool) {
	for _, key := range parts {
		switch a := v.(type) {
		case map[string]any:
			next, ok := a[key]
			if !ok {
				return nil, false
			}
			v = next
		case []any:
			i, ok := jsonIndex(key, len(a))
			if !ok {
				return nil, false
			}
			v = a[i]
		default:
			return nil, false
		}
	}
	return v, true
}

// Return the updated parent as well, since inserting into an array can move it.
func jsonEdit(v any, path []string, value any, remove bool) (any, bool) {
	if len(path) == 0 {
		return value, !remove
	}
	k, last := path[0], len(path) == 1
	switch a := v.(type) {
	case map[string]any:
		child, found := a[k]
		if !found && (!last || remove) {
			return nil, false
		}
		if last && remove {
			delete(a, k)
			return a, true
		}
		next, ok := jsonEdit(child, path[1:], value, remove)
		a[k] = next
		return a, ok
	case []any:
		if last && !remove && k == "-" {
			return append(a, value), true
		}
		i, ok := jsonIndex(k, len(a))
		if !ok {
			return nil, false
		}
		if last && remove {
			return slices.Delete(a, i, i+1), true
		}
		next, ok := jsonEdit(a[i], path[1:], value, remove)
		a[i] = next
		return a, ok
	}
	return nil, false
}
