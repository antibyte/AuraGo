package server

import (
	"context"
	"fmt"
	"time"

	"aurago/internal/config"
	"aurago/internal/findit"
	"aurago/internal/infra"
	"aurago/internal/storymaker"
	"aurago/internal/storymaker/render"
	"aurago/internal/tools"
)

// Poll only local, permission-filtered projections that have a subscriber.
// The first complete snapshot is a baseline. No historical outage, job or
// shortage is replayed at startup. A missing observation is never a recovery.
type flowObservations struct {
	stock          map[string]bool
	nodes          map[string]flowObservation
	jobs, editions map[string]string
}

type flowObservation struct {
	state   string
	count   int
	since   int64
	initial bool
}

func (s *Server) startFlowObservations(parent context.Context) {
	env := s.flowsCatalog
	env.observerOnce.Do(func() {
		ctx, cancel := context.WithCancel(parent)
		env.observerCancel = cancel
		env.observerDone = make(chan struct{})
		go func() {
			defer close(env.observerDone)
			ticker := time.NewTicker(30 * time.Second)
			defer ticker.Stop()
			var state flowObservations
			for ctx.Err() == nil {
				current := s.ConfigSnapshot()
				if current != nil && current.Flows.Enabled {
					s.refreshFlowCapabilities()
					check, end := context.WithTimeout(ctx, 10*time.Second)
					state.observe(check, s, current)
					end()
				} else {
					state = flowObservations{}
				}
				select {
				case <-ctx.Done():
					return
				case <-ticker.C:
				}
			}
		}()
	})
}

func (o *flowObservations) observe(ctx context.Context, s *Server, cfg *config.Config) {
	if !cfg.VirtualDesktop.Enabled || ctx.Err() != nil {
		*o = flowObservations{}
		return
	}
	wanted := s.MissionManagerV2.FlowAppWatches()
	send := func(kind, key, id string, count int, data map[string]string) {
		if ctx.Err() == nil && s.ConfigSnapshot() == cfg && wanted[kind] {
			s.MissionManagerV2.NotifyFlowAppEvent(kind, key, id, count, data)
		}
	}
	if (wanted["stock_low"] || wanted["stock_recovered"]) && tools.FindItAvailableFor(cfg) {
		s.findItMu.Lock()
		runtime := s.findIt
		s.findItMu.Unlock()
		if runtime != nil && runtime.store != nil {
			o.observeStock(ctx, runtime.store, send)
		}
	} else {
		o.stock = nil
	}
	if (wanted["infra_down"] || wanted["infra_recovered"]) && cfg.VirtualDesktop.Infra.Enabled && s.desktopInfraConfigAdmitted(cfg) {
		s.infraMu.Lock()
		runtime := s.infraRuntime
		s.infraMu.Unlock()
		if runtime != nil {
			snap, err := runtime.store.Snapshot(ctx)
			if err == nil {
				desktopInfraDecorateSnapshot(ctx, s, cfg, &snap)
				o.observeNodes(snap.Nodes, time.Now(), send)
			}
		}
	} else {
		o.nodes = nil
	}
	if (wanted["storymaker_ready"] || wanted["storymaker_failed"]) && cfg.Storymaker.Enabled && cfg.Storymaker.Agent.Enabled {
		if f, ok := storymaker.CurrentAgentFacade().(*storymakerAgentFacade); ok && f.s == s && f.Available() {
			o.observeRenders(ctx, f, send)
		}
	} else {
		o.jobs = nil
	}
	if (wanted["edition_ready"] || wanted["delivery_failed"]) && cfg.Newspaper.Enabled && s.Newspaper != nil {
		o.observeEditions(ctx, s, send)
	} else {
		o.editions = nil
	}
}

type flowSignal func(string, string, string, int, map[string]string)

func (o *flowObservations) observeStock(ctx context.Context, store *findit.Store, send flowSignal) {
	current := map[string]bool{}
	for offset := 0; offset < 2000; offset += 200 {
		value, err := store.Query(ctx, findit.QueryRequest{Operation: "search", Entity: "items", LowStock: true, Offset: offset, Limit: 200})
		page, ok := value.(findit.SearchResult)
		if err != nil || !ok || page.Total > 2000 {
			return
		}
		for _, row := range page.Items {
			item, ok := row.(findit.Item)
			if !ok {
				return
			}
			current[item.ID] = true
		}
		if offset+len(page.Items) >= page.Total {
			if len(current) != page.Total {
				return
			}
			break
		}
	}
	if o.stock != nil {
		stamp := fmt.Sprint(time.Now().UnixNano())
		for id := range current {
			if !o.stock[id] {
				send("stock_low", id, stamp, 0, map[string]string{"item_id": id})
			}
		}
		for id := range o.stock {
			if current[id] {
				continue
			}
			// A deleted item is not replenished.
			if _, err := store.Query(ctx, findit.QueryRequest{Operation: "availability", Entity: "items", ID: id}); err == nil {
				send("stock_recovered", id, stamp, 0, map[string]string{"item_id": id})
			}
		}
	}
	if ctx.Err() == nil {
		o.stock = current
	}
}

func (o *flowObservations) observeNodes(nodes []infra.Node, now time.Time, send flowSignal) {
	next := make(map[string]flowObservation)
	for _, node := range nodes {
		old, known := o.nodes[node.ID]
		if node.Live != infra.LiveLive && node.Live != infra.LiveOffline {
			if known {
				old.count = 0
				next[node.ID] = old
			}
			continue
		}
		if !known || old.state != node.Live {
			old = flowObservation{state: node.Live, since: now.UnixNano(), initial: !known}
		}
		old.count++
		next[node.ID] = old
		if old.initial || old.count > 120 {
			continue
		}
		event := "infra_down"
		if node.Live == infra.LiveLive {
			event = "infra_recovered"
		}
		send(event, node.ID, fmt.Sprint(old.since), old.count, map[string]string{"node_id": node.ID})
	}
	o.nodes = next
}

func (o *flowObservations) observeRenders(ctx context.Context, f storymaker.AgentFacade, send flowSignal) {
	projects, err := f.List(ctx)
	if err != nil {
		return
	}
	next := map[string]string{}
	for _, project := range projects[:min(100, len(projects))] {
		if ctx.Err() != nil {
			return
		}
		id := project.ProjectID
		st, err := f.Status(ctx, id)
		if err != nil {
			if previous, ok := o.jobs[id]; ok {
				next[id] = previous
			}
			continue
		}
		key := st.RenderJobID + "|" + st.RenderState
		next[id] = key
		if st.RenderJobID == "" || o.jobs == nil || o.jobs[id] == key || st.RenderStale || ctx.Err() != nil {
			continue
		}
		fields := map[string]string{"project_id": id, "job_id": st.RenderJobID, "revision": st.RenderRevision}
		switch st.RenderState {
		case render.StatusSucceeded:
			if st.OutputPath == "" || st.RenderRevision == "" {
				continue
			}
			fields["output_path"] = st.OutputPath
			send("storymaker_ready", id, st.RenderJobID, 0, fields)
		case render.StatusFailed, render.StatusInterrupted:
			send("storymaker_failed", id, st.RenderJobID, 0, fields)
		}
	}
	if ctx.Err() == nil {
		o.jobs = next
	}
}

func (o *flowObservations) observeEditions(ctx context.Context, s *Server, send flowSignal) {
	editions, err := s.Newspaper.List(ctx, 25)
	if err != nil {
		return
	}
	next := map[string]string{}
	for _, e := range editions {
		next[e.ID] = e.Hash
		if o.editions != nil && o.editions[e.ID] != e.Hash {
			send("edition_ready", e.ID, e.Hash, 0, map[string]string{"edition_id": e.ID, "revision": fmt.Sprint(e.Revision)})
		}
		deliveries, err := s.Newspaper.Deliveries(ctx, e.ID)
		if err != nil {
			return
		}
		for _, delivery := range deliveries {
			key := fmt.Sprintf("delivery-%d", delivery.ID)
			next[key] = delivery.Status
			if o.editions != nil && delivery.Status == "failed" && o.editions[key] != delivery.Status {
				send("delivery_failed", e.ID, key, 0, map[string]string{"edition_id": e.ID, "channel": delivery.Channel})
			}
		}
	}
	if ctx.Err() == nil {
		o.editions = next
	}
}
