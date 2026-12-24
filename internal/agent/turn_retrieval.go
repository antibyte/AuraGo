package agent

import (
	"context"
	"time"

	"aurago/internal/config"
	"aurago/internal/memory"
)

// The graph can start alongside the helper. Each subsequent stage shares
// one wait among its lookups. A timeout exhausts the remaining stages' wait.
var optionalLookupWait = 2 * time.Second

func memorySearchCovered(ctx context.Context, vdb memory.VectorDB, ranked []rankedMemory) bool {
	db, ok := vdb.(*memory.ChromemVectorDB)
	if !ok || len(ranked) == 0 {
		return false
	}
	ids := make([]string, len(ranked))
	for i := range ranked {
		ids[i] = ranked[i].docID
	}
	return db.CoversMemorySearch(ctx, ids)
}

// graphLookupPlan holds the limits of the prompt's knowledge graph search.
type graphLookupPlan struct {
	query          string
	onDemand       bool
	maxChars       int
	availableNodes int
	availableChars int
	searchNodes    int
	searchChars    int
}

func newGraphLookupPlan(cfg *config.Config, query string) graphLookupPlan {
	p := graphLookupPlan{query: query}
	maxNodes := cfg.Tools.KnowledgeGraph.MaxPromptNodes
	if maxNodes <= 0 || maxNodes > 3 {
		maxNodes = 3
	}
	p.maxChars = cfg.Tools.KnowledgeGraph.MaxPromptChars
	if p.maxChars <= 0 || p.maxChars > aggressiveKnowledgeContextChars {
		p.maxChars = aggressiveKnowledgeContextChars
	}
	p.searchNodes, p.searchChars = maxNodes, p.maxChars
	onDemand := cfg.Tools.Memory.OnDemandRetrieval
	if !onDemand.Enabled {
		return p
	}
	p.onDemand = true
	p.availableNodes = max(onDemand.MaxAvailableKGNodes, 0)
	p.availableChars = onDemand.MaxAvailableChars
	if p.availableChars <= 0 {
		p.availableChars = aggressiveAvailableContextChars
	}
	p.searchNodes = max(1+p.availableNodes, maxNodes)
	p.searchChars = p.maxChars + p.availableChars
	return p
}

// search only reads; the caller records the access of the hits it uses.
func (p graphLookupPlan) search(ctx context.Context, kg *memory.KnowledgeGraph) (memory.KnowledgeGraphContextResult, error) {
	return kg.SearchForContextStructuredContext(ctx, p.query, p.searchNodes, p.searchChars)
}

// contextText is the knowledge context that goes into the prompt.
func (p graphLookupPlan) contextText(result memory.KnowledgeGraphContextResult) string {
	if len(result.Nodes) == 0 {
		return ""
	}
	if p.onDemand {
		result = result.LimitNodes(0, 1)
	}
	return result.FormatContext(p.maxChars)
}

// graphLookup runs the graph search while the helper model works. It belongs to
// the turn: stop or finish joins it on every way out of the agent loop.
type graphLookup struct {
	cancel context.CancelFunc
	done   chan struct{}
	wait   *memory.QueryVectorWait
	// Written by the goroutine, read after done is closed.
	result     memory.KnowledgeGraphContextResult
	err        error
	elapsed    time.Duration
	hasContext bool
}

// startGraphLookup searches beside the caller. warm, if set, receives the
// context text the fusion will take its entity labels from.
func startGraphLookup(ctx context.Context, kg *memory.KnowledgeGraph, plan graphLookupPlan, warm func(context.Context, string)) *graphLookup {
	ctx, cancel := context.WithCancel(ctx)
	l := &graphLookup{cancel: cancel, done: make(chan struct{}), wait: memory.NewQueryVectorWait(optionalLookupWait)}
	go func() {
		started := time.Now()
		defer close(l.done)
		// The panic value may hold request data and is not reported.
		defer func() {
			if recover() != nil {
				l.result, l.err = memory.KnowledgeGraphContextResult{}, ErrRuntimePanic
			}
		}()
		l.result, l.err = plan.search(l.wait.Context(ctx), kg)
		l.elapsed = time.Since(started)
		if l.err == nil && warm != nil {
			text := plan.contextText(l.result)
			l.hasContext = text != ""
			warm(ctx, text)
		}
	}()
	return l
}

// Only start the selected reverse lookups once both inputs to fusion are known.
// A still-running graph search will warm these vectors at normal fusion time.
func (l *graphLookup) readyForFusion() bool {
	if l == nil {
		return false
	}
	select {
	case <-l.done:
		return l.err == nil && l.hasContext
	default:
		return false
	}
}

func (l *graphLookup) finish() (memory.KnowledgeGraphContextResult, error) {
	<-l.done
	l.cancel()
	return l.result, l.err
}

// stop cancels the search and waits for it. It may be called repeatedly and on
// a nil lookup.
func (l *graphLookup) stop() {
	if l == nil {
		return
	}
	l.cancel()
	<-l.done
}

// Unlike the selected queries, this hint may be discarded after ranking.
type localQueryWarmer interface {
	WarmLocalQueryVector(context.Context, string)
}

// queryVectorWarmer is implemented by vector stores that can fetch query vectors
// ahead of the search that needs them.
type queryVectorWarmer interface {
	WarmQueryVectors(ctx context.Context, queries []string)
}

func warmQueryVectors(ctx context.Context, vdb memory.VectorDB, queries ...string) {
	if warmer, ok := vdb.(queryVectorWarmer); ok && len(queries) > 0 {
		warmer.WarmQueryVectors(ctx, queries)
	}
}

// turnLookupTiming collects what one turn spent on its lookups. It only holds
// durations and counts, never message or memory text.
type turnLookupTiming struct {
	ran                                       bool
	guides, firstSearch, helper, secondSearch time.Duration
	predictive, graph, graphWait, fusion      time.Duration
	overLimit                                 int
}

func (t turnLookupTiming) logArgs() []any {
	return []any{
		"guides_ms", t.guides.Milliseconds(),
		"first_search_ms", t.firstSearch.Milliseconds(),
		"helper_ms", t.helper.Milliseconds(),
		"second_search_ms", t.secondSearch.Milliseconds(),
		"predictive_ms", t.predictive.Milliseconds(),
		"graph_ms", t.graph.Milliseconds(),
		"graph_wait_ms", t.graphWait.Milliseconds(),
		"fusion_ms", t.fusion.Milliseconds(),
		"over_limit", t.overLimit,
	}
}
