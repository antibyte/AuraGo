package sema

import (
	"strings"

	"aurago/internal/wasbas/types"
)

// mediaProc reports whether p is declared in the media prelude module
// (@prelude/media.bas): ImagePixels, SetImagePixels, Polygon, FillPolygon,
// MicSamples and SoundSamples. Threads and QB files may not use them.
func (c *checker) mediaProc(p *Proc) bool {
	return p != nil && p.Module.isPrelude() && p.Module.Name == "media"
}

// aiProc reports whether p is a procedure in the ai or llm prelude that
// threads may not call: every procedure except the pure
// Similarity. The rewritten __AiUnderstand and __AiStartUnderstand count too.
func (c *checker) aiProc(p *Proc) bool {
	return c.aiModuleProc(p) && fold(p.Name) != "similarity"
}

// aiModuleProc reports whether p is declared by either AI prelude.
func (c *checker) aiModuleProc(p *Proc) bool {
	return p != nil && p.Module.isPrelude() && (p.Module.Name == "ai" || p.Module.Name == "llm")
}

// aiPublicName is the name the user wrote for a call of p: the Private
// __AiUnderstand and __AiStartUnderstand stand for Understand and
// StartUnderstand.
func aiPublicName(p *Proc) string {
	if n := p.Name; len(n) > 4 && n[:4] == "__Ai" {
		return n[4:]
	}
	return p.Name
}

// aiJobMember reports whether m is a member of the Job class of the ai module.
func (c *checker) aiJobMember(m *types.Member) bool {
	if m == nil {
		return false
	}
	ct, ok := m.Owner.(*types.ClassType)
	if !ok {
		return false
	}
	ci := c.prog.ClassInfo[ct]
	return ci != nil && ci.Module.isPrelude() && ci.Module.Name == "ai" && strings.HasPrefix(ct.Name, "Job")
}
