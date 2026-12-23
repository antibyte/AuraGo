package mailer

import (
	"strconv"
	"strings"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

// Bounds for the derived text part. The input already passed SanitizeHTML; quote
// prefixes repeat per line, so their depth and the output are limited too.
const (
	maxPlainTextBytes  = 4 << 20
	maxPlainTextDepth  = 128
	maxPlainTextIndent = 8
)

// outgoingText is the text/plain part of a draft. Draft.Text holds the editor's
// markup, so a draft with HTML gets its text from that HTML. KeepText marks a
// caller that wrote its own text part. safeHTML is the sanitized Draft.HTML.
func outgoingText(draft Draft, safeHTML string) string {
	if draft.HTML == "" || draft.KeepText {
		return draft.Text
	}
	text, ok := plainTextFromHTML(safeHTML)
	if !ok {
		return draft.Text
	}
	return text
}

type plainText struct {
	out    strings.Builder
	breaks int      // newlines owed before the next content
	space  bool     // one collapsed blank owed within the line
	quote  int      // open quotations
	lists  int      // open lists
	marker string   // marker owed to the current list item
	indent []string // continuation indent of the open list items
	last   int      // quote depth of the last written line
	failed bool
}

// plainTextFromHTML renders mail HTML as readable plain text. ok is false when
// the input cannot be parsed or exceeds a bound.
func plainTextFromHTML(input string) (string, bool) {
	if len(input) > maxMailHTMLBytes {
		return "", false
	}
	nodes, err := html.ParseFragment(strings.NewReader(input), &html.Node{Type: html.ElementNode, Data: "div", DataAtom: atom.Div})
	if err != nil {
		return "", false
	}
	p := &plainText{}
	for _, node := range nodes {
		p.node(node, 0, false)
	}
	if p.failed {
		return "", false
	}
	lines := strings.Split(p.out.String(), "\n")
	for i, line := range lines {
		line = strings.TrimRight(line, " \t\r")
		// The signature delimiter is "-- " with its blank.
		if strings.TrimLeft(line, "> ") == "--" {
			line += " "
		}
		lines[i] = line
	}
	return strings.Join(lines, "\n"), true
}

func (p *plainText) lineBreak(count int) {
	p.space = false
	if count > p.breaks {
		p.breaks = count
	}
}

// block separates a block from its surroundings with one blank line, but keeps
// list items and their content together.
func (p *plainText) block() {
	if p.lists > 0 {
		p.lineBreak(1)
		return
	}
	p.lineBreak(2)
}

func quotePrefix(depth int) string {
	return strings.Repeat("> ", min(depth, maxPlainTextIndent))
}

// write adds text without line breaks, opening a new line first when one is owed.
func (p *plainText) write(text string) {
	if text == "" || p.failed {
		return
	}
	start := p.out.Len() == 0
	if !start && p.breaks > 0 {
		p.out.WriteByte('\n')
		if p.breaks > 1 {
			// A blank line stays quoted only inside one quotation.
			p.out.WriteString(quotePrefix(min(p.last, p.quote)))
			p.out.WriteByte('\n')
		}
		start = true
	}
	if start {
		p.out.WriteString(quotePrefix(p.quote))
		indent := p.indent
		if p.marker != "" && len(indent) > 0 {
			indent = indent[:len(indent)-1]
		}
		for i := 0; i < len(indent) && i < maxPlainTextIndent; i++ {
			p.out.WriteString(indent[i])
		}
		p.out.WriteString(p.marker)
		p.marker = ""
	} else if p.space {
		p.out.WriteByte(' ')
	}
	p.breaks, p.space, p.last = 0, false, p.quote
	p.out.WriteString(text)
	if p.out.Len() > maxPlainTextBytes {
		p.failed = true
	}
}

func isHTMLSpace(r rune) bool {
	return r == ' ' || r == '\n' || r == '\t' || r == '\r' || r == '\f'
}

// words writes running text with HTML whitespace collapsed. Other Unicode
// spaces and characters stay as they are; the no-break space becomes a blank.
func (p *plainText) words(data string) {
	if data == "" {
		return
	}
	if isHTMLSpace(rune(data[0])) {
		p.space = true
	}
	for i, word := range strings.FieldsFunc(data, isHTMLSpace) {
		if i > 0 {
			p.space = true
		}
		p.write(strings.ReplaceAll(word, "\u00a0", " "))
	}
	if isHTMLSpace(rune(data[len(data)-1])) {
		p.space = true
	}
}

func (p *plainText) preformatted(data string) {
	for i, line := range strings.Split(data, "\n") {
		if i > 0 {
			if p.breaks > 0 {
				p.write(" ") // keeps an empty line; trailing blanks are trimmed
			}
			p.breaks = 1
		}
		p.write(line)
	}
}

func plainAttribute(n *html.Node, key string) string {
	for _, a := range n.Attr {
		if a.Namespace == "" && a.Key == key {
			return strings.TrimSpace(a.Val)
		}
	}
	return ""
}

// sameAddress reports whether a link label already shows its target.
func sameAddress(label, address string) bool {
	short := func(value string) string {
		value = strings.ToLower(strings.TrimSpace(value))
		for _, prefix := range []string{"https://", "http://", "mailto:"} {
			value = strings.TrimPrefix(value, prefix)
		}
		return strings.TrimSuffix(value, "/")
	}
	return short(label) == short(address)
}

func nodeText(n *html.Node, out *strings.Builder, depth int) {
	if depth > maxPlainTextDepth || out.Len() > 4096 {
		return
	}
	if n.Type == html.TextNode {
		out.WriteString(n.Data)
	}
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		nodeText(child, out, depth+1)
	}
}

func (p *plainText) link(n *html.Node, depth int, pre bool) {
	p.children(n, depth, pre)
	href := plainAttribute(n, "href")
	lower := strings.ToLower(href)
	mail := strings.HasPrefix(lower, "mailto:")
	if !mail && !strings.HasPrefix(lower, "http://") && !strings.HasPrefix(lower, "https://") {
		return
	}
	if mail {
		href = href[len("mailto:"):]
	}
	var label strings.Builder
	nodeText(n, &label, depth)
	switch {
	case strings.TrimSpace(label.String()) == "":
		// An image link shows its alt text; without one only the address remains.
		if image := n.FirstChild; image != nil && image.DataAtom == atom.Img && plainAttribute(image, "alt") != "" {
			p.space = true
			p.write("(" + href + ")")
		} else {
			p.write(href)
		}
	case !sameAddress(label.String(), href):
		p.space = true
		p.write("(" + href + ")")
	}
}

func (p *plainText) list(n *html.Node, depth int, pre bool) {
	p.block()
	number := 1
	if start, err := strconv.Atoi(plainAttribute(n, "start")); err == nil {
		number = start
	}
	p.lists++
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		if child.DataAtom != atom.Li {
			p.node(child, depth+1, pre)
			continue
		}
		marker := "- "
		if n.DataAtom == atom.Ol {
			marker = strconv.Itoa(number) + ". "
			number++
		}
		p.lineBreak(1)
		p.marker = marker
		p.indent = append(p.indent, strings.Repeat(" ", len(marker)))
		p.children(child, depth+1, pre)
		p.indent = p.indent[:len(p.indent)-1]
		p.marker = ""
		p.lineBreak(1)
	}
	p.lists--
	p.block()
}

func (p *plainText) children(n *html.Node, depth int, pre bool) {
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		p.node(child, depth+1, pre)
	}
}

func (p *plainText) node(n *html.Node, depth int, pre bool) {
	if depth > maxPlainTextDepth {
		p.failed = true
	}
	if p.failed {
		return
	}
	switch n.Type {
	case html.TextNode:
		if pre {
			p.preformatted(n.Data)
		} else {
			p.words(n.Data)
		}
		return
	case html.ElementNode:
	default:
		return
	}
	if mailHTMLBlocked[n.Data] {
		return
	}
	switch n.DataAtom {
	case atom.Br:
		p.space = false
		p.breaks = min(p.breaks+1, 2)
	case atom.Img:
		if alt := plainAttribute(n, "alt"); alt != "" {
			p.write("[" + strings.Join(strings.FieldsFunc(alt, isHTMLSpace), " ") + "]")
		}
	case atom.A:
		p.link(n, depth, pre)
	case atom.Ul, atom.Ol:
		p.list(n, depth, pre)
	case atom.Blockquote:
		p.block()
		p.quote++
		p.children(n, depth, pre)
		p.quote--
		p.block()
	case atom.Pre:
		p.block()
		p.children(n, depth, true)
		p.block()
	case atom.Hr:
		p.block()
		p.write("---")
		p.block()
	case atom.P, atom.H1, atom.H2, atom.H3, atom.H4, atom.H5, atom.H6, atom.Table, atom.Dl:
		p.block()
		p.children(n, depth, pre)
		p.block()
	case atom.Div, atom.Tr, atom.Dt, atom.Dd, atom.Caption, atom.Li:
		p.lineBreak(1)
		p.children(n, depth, pre)
		p.lineBreak(1)
	case atom.Td, atom.Th:
		if p.breaks == 0 && p.out.Len() > 0 {
			p.space = true
			p.write("|")
			p.space = true
		}
		p.children(n, depth, pre)
	default:
		p.children(n, depth, pre)
	}
}
