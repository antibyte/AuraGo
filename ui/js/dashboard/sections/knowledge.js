// AuraGo dashboard – section "knowledge": the knowledge graph loader (rendering: widgets-knowledge.js).
// Classic script, loaded with defer in sidebar order after widgets-knowledge.js and before dashboard-events.js.
// Its declarations stay global: inline onclick strings and other dashboard scripts call them by name. The last
// statement registers the section loader with DashSections (dash-sections.js); main.js#loadSectionContent runs it.

        let knowledgeLoadVersion = 0;

        async function loadSectionKnowledge({ force = false } = {}) {
            const version = ++knowledgeLoadVersion;
            const searchVersion = ++knowledgeSearchVersion;
            const kgCards = [
                'card-knowledge-graph-summary',
                'card-knowledge-graph-health',
                'card-knowledge-graph-quality',
                'card-knowledge-graph-results',
                'card-knowledge-graph-visual',
            ];
            kgCards.forEach((id) => CardState.setLoading(id));

            const opts = sectionFetch(force);
            const [importantR, statsR, qualityR, healthR, allNodesR] = await Promise.all([
                API.getWithStatus('/api/knowledge-graph/important?limit=30&min_score=15', opts),
                API.getWithStatus('/api/knowledge-graph/stats', opts),
                API.getWithStatus('/api/knowledge-graph/quality?limit=6', opts),
                API.getWithStatus('/api/knowledge-graph/health', opts),
                KnowledgeGraphState.showAll ? API.getWithStatus('/api/knowledge-graph/nodes?limit=200', opts) : null,
            ]);
            if (version !== knowledgeLoadVersion) return false;
            const important = Array.isArray(importantR.data) ? importantR.data : [];
            const nodesR = allNodesR || importantR;
            const nodes = Array.isArray(nodesR.data) ? nodesR.data : [];
            const edgesR = nodes.length ? await API.getWithStatus('/api/knowledge-graph/edges?limit=200', opts) : { ok: true, data: [] };
            if (version !== knowledgeLoadVersion) return false;
            const graphOK = importantR.ok && nodesR.ok && edgesR.ok;
            if (!graphOK) {
                const wrap = document.getElementById('knowledge-graph-visual');
                if (wrap) destroyKnowledgeGraphVisual(wrap);
            }

            const firstKnowledgeStatus = (...responses) => {
                const failed = responses.find((r) => !r.ok);
                return failed ? failed.status : 0;
            };
            const markKnowledgeCard = (cardId, ok, status) => {
                ok ? CardState.setLoaded(cardId) : CardState.setError(cardId, loadTabKnowledge, { status });
            };
            markKnowledgeCard('card-knowledge-graph-summary', importantR.ok && statsR.ok, firstKnowledgeStatus(importantR, statsR));
            markKnowledgeCard('card-knowledge-graph-health', healthR.ok, healthR.status);
            markKnowledgeCard('card-knowledge-graph-quality', qualityR.ok, qualityR.status);
            const graphStatus = firstKnowledgeStatus(importantR, nodesR, edgesR);
            markKnowledgeCard('card-knowledge-graph-results', graphOK, graphStatus);
            markKnowledgeCard('card-knowledge-graph-visual', graphOK, graphStatus);

            const edges = Array.isArray(edgesR.data) ? edgesR.data.filter(e => e.relation !== 'co_mentioned_with') : [];
            if (importantR.ok && statsR.ok) {
                KnowledgeGraphState.stats = statsR.data;
                renderKnowledgeGraphSummary(important, edges, statsR.data);
                renderKnowledgeGraphFilters();
            }
            if (healthR.ok) {
                renderKnowledgeGraphHealth(healthR.data);
            }
            if (qualityR.ok) {
                renderKnowledgeGraphQuality(qualityR.data);
            }
            if (!graphOK) return false;
            KnowledgeGraphState.unfilteredNodes = nodes;
            KnowledgeGraphState.unfilteredEdges = edges;
            applyKnowledgeGraphFilters();

            if (KnowledgeGraphState.focusNodeId) {
                await loadKnowledgeGraphNodeDetail(KnowledgeGraphState.focusNodeId);
            } else {
                renderKnowledgeGraphDetailEmpty();
            }

            if (version !== knowledgeLoadVersion) return false;
            if (searchVersion === knowledgeSearchVersion) {
                const query = document.getElementById('knowledge-search-input')?.value.trim() || '';
                return executeKnowledgeGraphSearch(query, force);
            }
        }

        function filterEdgesForDisplay(edges, nodes) {
            if (!Array.isArray(edges) || !Array.isArray(nodes)) return [];
            const nodeIDs = new Set(nodes.map(n => n.id));
            return edges.filter(e => nodeIDs.has(e.source) && nodeIDs.has(e.target));
        }

        // Fresh reload after knowledge-graph edits: widgets-knowledge.js and the knowledge
        // card retry buttons call this name.
        function loadTabKnowledge() {
            return loadSectionContent('knowledge', { force: true });
        }

        DashSections.register({ id: 'knowledge', load: loadSectionKnowledge });
