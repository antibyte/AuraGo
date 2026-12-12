package interp

import (
	"encoding/xml"
	"io"
	"regexp"
	"strconv"
	"strings"
)

// Preserve qualified names literally. Never accept a DTD, external entity or
// custom character set. A nameless node is a text run in mixed content.
type xmlNode struct {
	name, text string
	attrs      map[string]string
	content    []*xmlNode
}

var xmlName = regexp.MustCompile("^[A-Za-z_:][A-Za-z0-9_.:-]*$")
var xmlStep = regexp.MustCompile("^([A-Za-z_:][A-Za-z0-9_.:-]*)(?:\\[([1-9][0-9]*)\\])?$")
var xmlEscaper = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", "\"", "&quot;", "'", "&apos;", "\r", "&#13;")

func xmlChars(s string) bool {
	for _, r := range s {
		if r < 32 && r != '\t' && r != '\n' && r != '\r' || r == 0xfffe || r == 0xffff {
			return false
		}
	}
	return true
}
func xmlEscape(s string) string {
	if !xmlChars(s) {
		return ""
	}
	return xmlEscaper.Replace(s)
}

func parseXML(s string) *xmlNode {
	if len(s) > maxDocument || !xmlChars(s) {
		return nil
	}
	d := xml.NewDecoder(strings.NewReader(strings.TrimPrefix(s, "\ufeff")))
	qualified := func(n xml.Name) string {
		if n.Space != "" {
			return n.Space + ":" + n.Local
		}
		return n.Local
	}
	var stack []*xmlNode
	var root *xmlNode
	count := 0
	for {
		token, err := d.RawToken()
		if err == io.EOF && len(stack) == 0 {
			return root
		}
		if err != nil {
			return nil
		}
		var parent *xmlNode
		if len(stack) > 0 {
			parent = stack[len(stack)-1]
		}
		switch t := token.(type) {
		case xml.StartElement:
			count++
			name := qualified(t.Name)
			if count > 16384 || len(stack) >= maxDepth || !xmlName.MatchString(name) {
				return nil
			}
			n := &xmlNode{name: name, attrs: make(map[string]string)}
			for _, a := range t.Attr {
				k := qualified(a.Name)
				if _, dup := n.attrs[k]; dup || !xmlName.MatchString(k) {
					return nil
				}
				n.attrs[k] = a.Value
			}
			if parent != nil {
				parent.content = append(parent.content, n)
			} else if root != nil {
				return nil
			} else {
				root = n
			}
			stack = append(stack, n)
		case xml.EndElement:
			if parent == nil || parent.name != qualified(t.Name) {
				return nil
			}
			stack = stack[:len(stack)-1]
		case xml.CharData:
			if parent != nil {
				parent.content = append(parent.content, &xmlNode{text: string(t)})
			} else if strings.Trim(string(t), " \r\n\t") != "" {
				return nil
			}
		case xml.Directive:
			return nil
		}
	}
}

func (n *xmlNode) children() []*xmlNode {
	var a []*xmlNode
	if n != nil {
		for _, c := range n.content {
			if c.name != "" {
				a = append(a, c)
			}
		}
	}
	return a
}
func (n *xmlNode) find(path string) *xmlNode {
	if n == nil || path == "" || path == "/" {
		return n
	}
	if path[0] != '/' || strings.Count(path, "/") > maxDepth {
		return nil
	}
	parts := strings.Split(path[1:], "/")
	if parts[0] != n.name {
		return nil
	}
	for _, part := range parts[1:] {
		step := xmlStep.FindStringSubmatch(part)
		if step == nil {
			return nil
		}
		index := 1
		if step[2] != "" {
			index, _ = strconv.Atoi(step[2])
		}
		var child *xmlNode
		for _, c := range n.content {
			if c.name == step[1] {
				index--
				if index == 0 {
					child = c
					break
				}
			}
		}
		if child == nil {
			return nil
		}
		n = child
	}
	return n
}

func (n *xmlNode) serialize(textOnly bool) string {
	var b strings.Builder
	var visit func(*xmlNode)
	visit = func(x *xmlNode) {
		if x.name == "" {
			if textOnly {
				b.WriteString(x.text)
			} else {
				b.WriteString(xmlEscape(x.text))
			}
			return
		}
		if !textOnly {
			b.WriteString("<" + x.name)
			for _, k := range sortedKeys(x.attrs) {
				b.WriteString(" " + k + "=\"" + xmlEscape(x.attrs[k]) + "\"")
			}
			if len(x.content) == 0 || len(x.content) == 1 && x.content[0].name == "" && x.content[0].text == "" {
				b.WriteString("/>")
				return
			}
			b.WriteByte('>')
		}
		for _, c := range x.content {
			visit(c)
		}
		if !textOnly {
			b.WriteString("</" + x.name + ">")
		}
	}
	visit(n)
	return b.String()
}
