package sema

import (
	"fmt"
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Calls of the ai prelude module (AI plan 2, contracts K4 and K6): the tool
// sets of Understand, the typing of the __Ai intrinsics and the record
// schemas of Extract.

// aiMaxTools is the size of a tool set above which Understand warns (WB3206).
const aiMaxTools = 5

// AiDecodeKind says what an __AiResult or __AiSchema call decodes or names.
type AiDecodeKind uint8

// The decoders of __AiResult and the constant of __AiSchema.
const (
	AiDecodeVector        AiDecodeKind = iota + 1 // Single(): the embedding blob
	AiDecodeUnderstanding                         // the Understanding class of the ai module
	AiDecodeRecord                                // a record Type that Extract fills
	AiSchemaOf                                    // __AiSchema: the schema constant of a record Type
	AiDecodeTranscript                            // the Transcript class of the ai module
	AiDecodeScene                                 // the Scene class of the ai module
)

// AiDecode is recorded on the Call of __AiResult and __AiSchema. Proc is the
// BASIC decoder (__AiUnderstandDecode, or __AiExtractArgs for a record) and
// Record the schema and fields of a record Type.
type AiDecode struct {
	Kind   AiDecodeKind
	Proc   *Proc
	Record *AiRecord
}

// AiRecord is the schema of one record Type: the one-tool JSON array and the
// properties in field order.
type AiRecord struct {
	Type   *types.StructType
	Schema string
	Params []AiParam
}

// aiState is the checker state of the ai calls. sets holds the Tool Subs of
// each Understand tool set in argument order (k = position + 1); understands
// the spans of calls that name no Tool Sub (WB2613 when the program has none).
type aiState struct {
	sets        [][]*Proc
	setKey      map[string]int
	records     map[*types.StructType]*AiRecord
	understands []source.Span
}

// aiProc reports whether p is a Public procedure of the ai prelude module
// called name (the user's own declaration of that name is another procedure).
func aiProc(p *Proc, names ...string) bool {
	if p == nil || p.Module == nil || !p.Module.isPrelude() || p.Module.Name != "ai" {
		return false
	}
	for _, n := range names {
		if fold(p.Name) == fold(n) {
			return true
		}
	}
	return false
}

// aiUnderstand handles a call of the prelude Understand or StartUnderstand
// before its arguments are checked. With Tool Sub names after the text, the
// call becomes a call of the Private __AiUnderstand or __AiStartUnderstand
// with the number k of its tool set as a literal; the call is handled even
// after an error. Without them it stays a call of the Public procedure.
func (c *checker) aiUnderstand(name *ast.Ident, sym *Symbol, args []ast.Expr) (*Call, bool) {
	if sym.Proc == nil || !aiProc(sym.Proc, "Understand", "StartUnderstand") {
		return nil, false
	}
	if len(args) < 2 {
		if len(args) == 1 && args[0] != nil {
			c.ai.understands = append(c.ai.understands, name.S)
		}
		return nil, false
	}
	if args[0] == nil {
		return nil, false
	}
	var procs []*Proc
	seen := map[*Proc]bool{}
	ok := true
	for _, x := range args[1:] {
		id, plain := x.(*ast.Ident)
		if !plain {
			if x != nil {
				c.report("WB2617", x.Span(), "name", name.Name)
			}
			ok = false
			continue
		}
		s := c.lookupIdent(id)
		switch {
		case s == nil:
			c.report("WB2001", id.S, "name", id.Name)
			ok = false
		case s.Kind != SymProc || s.Proc == nil || s.Proc.Decl == nil || !s.Proc.Decl.Tool || s.Proc.Decl.Function:
			c.report("WB2612", id.S, "name", id.Name)
			ok = false
		default:
			c.info.Uses[id] = s
			if !seen[s.Proc] {
				seen[s.Proc] = true
				procs = append(procs, s.Proc)
			}
		}
	}
	text := c.expr(args[0])
	if !ok || text == nil {
		return nil, true
	}
	if len(procs) > aiMaxTools {
		c.report("WB3206", args[1].Span(), "n", strconv.Itoa(len(procs)))
	}
	target := "__AiUnderstand"
	if fold(sym.Proc.Name) == "startunderstand" {
		target = "__AiStartUnderstand"
	}
	p := c.preludeProc("ai", target)
	if p == nil || p.Sig == nil || len(p.Sig.Params) != 2 {
		c.internal(name.S, "prelude procedure ai."+target+" is missing")
		return nil, true
	}
	k := c.aiSet(procs)
	lit := &ast.IntLit{Base: ast.Base{S: name.S}, Value: uint64(k), Text: strconv.Itoa(k)}
	return c.userCall(name, p, []ast.Expr{args[0], lit}), true
}

// aiSet returns the number k of the tool set procs: an identical list shares
// its k, a new one gets the next number (1, 2, ... in first-use order).
func (c *checker) aiSet(procs []*Proc) int {
	var key strings.Builder
	for _, p := range procs {
		fmt.Fprintf(&key, "%p,", p)
	}
	if k, ok := c.ai.setKey[key.String()]; ok {
		return k
	}
	if c.ai.setKey == nil {
		c.ai.setKey = map[string]int{}
	}
	c.ai.sets = append(c.ai.sets, procs)
	k := len(c.ai.sets)
	c.ai.setKey[key.String()] = k
	return k
}

// aiAttach completes the AiInfo of aiTools: the tool sets of the Understand
// calls (global numbers by position in info.Tools, the JSON per set), the
// record schemas, and WB2613 for an Understand call in a program without Tool
// Subs.
func (c *checker) aiAttach(info *AiInfo) {
	number := map[*Proc]int{}
	for i, t := range info.Tools {
		if t.Proc != nil {
			number[t.Proc] = i + 1
		}
	}
	for _, procs := range c.ai.sets {
		var nums []int
		var tools []*AiTool
		for _, p := range procs {
			if n, ok := number[p]; ok {
				nums = append(nums, n)
				tools = append(tools, info.Tools[n-1])
			}
		}
		info.Sets = append(info.Sets, nums)
		info.SetJSON = append(info.SetJSON, toolsJSON(tools))
	}
	if len(info.Tools) == 0 {
		for _, s := range c.ai.understands {
			c.report("WB2613", s)
		}
	}
	info.Records = c.ai.records
}

// aiRecord builds, once per Type, the record schema of an Extract Type; nil
// when a field has a type the model cannot fill.
func (c *checker) aiRecord(st *types.StructType) *AiRecord {
	if r, ok := c.ai.records[st]; ok {
		return r
	}
	var rec *AiRecord
	if schema, ok := recordSchema(c.fs, st); ok {
		rec = &AiRecord{Type: st, Schema: schema}
		for _, f := range st.Fields {
			p := AiParam{Name: f.Name, Optional: true}
			p.Type, p.Enum, _, _ = aiPropType(f.Type)
			rec.Params = append(rec.Params, p)
		}
	}
	if c.ai.records == nil {
		c.ai.records = map[*types.StructType]*AiRecord{}
	}
	c.ai.records[st] = rec
	return rec
}

// aiSample checks the sample argument of __AiSchema and __AiResult and returns
// what it decodes, or nil after WB2614. The error is at the user's site: the
// instantiation when inside an instance, else the argument.
func (c *checker) aiSample(x ast.Expr, t types.Type, schema bool) *AiDecode {
	var dec *AiDecode
	switch tt := t.(type) {
	case *types.StructType:
		if r := c.aiRecord(tt); r != nil {
			if schema {
				dec = &AiDecode{Kind: AiSchemaOf, Record: r}
			} else if p := c.preludeProc("ai", "__AiExtractArgs"); p != nil {
				dec = &AiDecode{Kind: AiDecodeRecord, Proc: p, Record: r}
			}
		}
	case *types.ArrayType:
		if !schema && tt.Rank == 1 && tt.Elem.Kind() == types.Single {
			dec = &AiDecode{Kind: AiDecodeVector}
		}
	case *types.ClassType:
		if !schema && tt.Module == "@ai" {
			switch tt.Name {
			case "Understanding":
				if p := c.preludeProc("ai", "__AiUnderstandDecode"); p != nil {
					dec = &AiDecode{Kind: AiDecodeUnderstanding, Proc: p}
				}
			case "Transcript":
				if p := c.preludeProc("ai", "__AiTranscriptDecode"); p != nil {
					dec = &AiDecode{Kind: AiDecodeTranscript, Proc: p}
				}
			case "Scene":
				if p := c.preludeProc("ai", "__AiSceneDecode"); p != nil {
					dec = &AiDecode{Kind: AiDecodeScene, Proc: p}
				}
			}
		}
	}
	if dec == nil {
		span := x.Span()
		if c.inst != nil {
			span = c.inst.root().site
		}
		c.add(diag.New("WB2614", span))
		return nil
	}
	return dec
}
