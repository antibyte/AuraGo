package llm

import "strings"

const (
	maxAnthropicBreakpoints = 4
	// Anthropic looks back about 20 blocks from a mark for an earlier entry.
	anthropicBreakpointGap = 18
	demotedTurnContext     = systemNoticeLabel + "\n" + TurnContextHeading
)

type anthropicBlockRef struct {
	message int
	block   *anthropicContentBlock
}

// cacheableAnthropicBlock excludes thinking (native) and blank text blocks.
func cacheableAnthropicBlock(block *anthropicContentBlock) bool {
	if block.native != nil {
		return false
	}
	return block.Type != "text" || strings.TrimSpace(strings.ReplaceAll(block.Text, "\u200b", "")) != ""
}

// placeAnthropicMessageBreakpoints marks the end of the running loop and the end
// of the history before the turn context, plus one bridging mark when the
// lookback would not reach the previous request's entry.
func placeAnthropicMessageBreakpoints(ant *anthropicRequest) {
	turnPresent := false
	if system, ok := ant.System.([]anthropicContentBlock); ok {
		for _, block := range system {
			turnPresent = turnPresent || IsTurnContextText(block.Text)
		}
	}
	// Every string becomes a block list, so that the shape of a message never
	// depends on whether it carries a mark.
	var refs []anthropicBlockRef
	contents := make([]any, len(ant.Messages))
	for i, message := range ant.Messages {
		contents[i] = message.Content
		if text, ok := message.Content.(string); ok && text != " " {
			contents[i] = []anthropicContentBlock{{Type: "text", Text: text}}
		}
		blocks, ok := contents[i].([]anthropicContentBlock)
		if !ok {
			refs = append(refs, anthropicBlockRef{message: i, block: &anthropicContentBlock{Type: "text"}})
			continue
		}
		for j := range blocks {
			refs = append(refs, anthropicBlockRef{message: i, block: &blocks[j]})
		}
	}
	turn := -1
	for i, ref := range refs {
		if strings.HasPrefix(ref.block.Text, demotedTurnContext) {
			turn = i
		}
	}
	if len(ant.Tools) == 0 && !turnPresent && turn < 0 || len(refs) == 0 {
		return
	}
	for i := range ant.Messages {
		ant.Messages[i].Content = contents[i]
	}

	// lastBefore returns the last cacheable block in refs[:end], or -1.
	lastBefore := func(end int) int {
		for i := end - 1; i >= 0; i-- {
			if cacheableAnthropicBlock(refs[i].block) {
				return i
			}
		}
		return -1
	}
	// firstOf returns the index of the first block of a message.
	firstOf := func(message int) int {
		for i, ref := range refs {
			if ref.message == message {
				return i
			}
		}
		return len(refs)
	}
	hasToolResult := func(message int) bool {
		for _, ref := range refs {
			if ref.message == message && ref.block.Type == "tool_result" {
				return true
			}
		}
		return false
	}

	lastMessage := len(ant.Messages) - 1
	loopEnd := lastBefore(len(refs))
	if loopEnd >= 0 && refs[loopEnd].message != lastMessage {
		loopEnd = -1
	}
	historyEnd := -1
	if turn >= 0 {
		historyEnd = lastBefore(turn)
	}
	extra := -1
	if hasToolResult(lastMessage) {
		// Loop running: bridge to where the previous request ended.
		if loopEnd-historyEnd > anthropicBreakpointGap {
			for i := lastMessage; i >= 0; i-- {
				if ant.Messages[i].Role == "assistant" {
					extra = lastBefore(firstOf(i))
					break
				}
			}
		}
	} else {
		// New turn: bridge to where the previous turn's history ended.
		for i := lastMessage - 1; i >= 0; i-- {
			if ant.Messages[i].Role == "user" && !hasToolResult(i) {
				if candidate := lastBefore(firstOf(i)); historyEnd-candidate > anthropicBreakpointGap {
					extra = candidate
				}
				break
			}
		}
	}

	marks := 0
	for _, i := range []int{loopEnd, historyEnd, extra} {
		if i >= 0 && refs[i].block.CacheControl == nil {
			refs[i].block.CacheControl = &anthropicCacheControl{Type: "ephemeral"}
			marks++
		}
	}
	if system, ok := ant.System.([]anthropicContentBlock); ok {
		for _, block := range system {
			if block.CacheControl != nil {
				marks++
			}
		}
	}
	if len(ant.Tools) > 0 && marks+1 > maxAnthropicBreakpoints {
		// The system mark already covers the tools.
		ant.Tools[len(ant.Tools)-1].CacheControl = nil
	}
}
