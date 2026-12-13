# External training repository

The versioned synthetic datasets, curated operation fixtures, Python validators,
Unsloth environment and Needle3 research live in
[antibyte/agotrain](https://github.com/antibyte/agotrain), normally checked out at
`../agotrain`. AuraGo does not need that repository to build or run.

AuraGo retains `disposable/export_tools` and `disposable/import_training_traces`:
they import the real internal schemas, manual catalog and credential scrubber.
Moving or duplicating these Go packages into an unrelated module would break Go's
`internal` boundary and let training drift away from the runtime contract.

## Verify and refresh

Forma training pairs cover the seven `forma_model` operations in German and
English. Use synthetic model IDs and short, complete Forma-Pipe programs. Pin
the revision when revising or exporting a model. Game Maker assets are created
within the bound game job and use its separate asset tool.

ECalc has paired German/English fixtures for all eight calculator, table, code and pinout operations. Storymaker covers all six asynchronous project operations with synthetic project IDs. Co-agent examples explicitly manage only the initiating session and request cancellation directly. Preserve Kaggle/FindIt and other curated contracts when refreshing; never replace a complete local training history with an older remote pin.

`virtual_computer_ui` has paired German/English fixtures for all 25 operations. Fixtures bind the workspace explicitly, use qualified Accessibility references, and require a fresh screenshot plus window for coordinate actions. Preserve the native/browser routing and never generate automatic retries for uncertain UI mutations.

The 500 negative examples stay balanced across five categories as the catalog grows;
successive catalog rotations must not repeat a tool's negative-case variant.

Automatic-retry (`tool_recovery`) examples retry only reads. The exporter classifies
each fixture with the runtime action policy (`agent.DescribeAction`, the check that
refuses mutations of read-only tools); `sql_query` statements count as reads only
when `sqlconnections.DetectStatementType` returns SELECT, and `context_manager`
`compact`/`drop` count as mutations. A rotating tool without a read hands its row
to the read tools in turn. Validation rejects any conversation that repeats an
identical mutating call, so `--check` enforces the rule in both repositories.

From the AuraGo root:

```sh
go run ./disposable/export_tools --out ../agotrain/training --check
go run ./disposable/export_tools --source ../agotrain/training --manual-router-out ../agotrain/training/needle3/catalog.json --check
```

The exporter defaults to `../agotrain/training`; explicit paths support other
checkout layouts. Remove `--check` to regenerate after reviewing the curated
manifests. `--bootstrap-contracts` creates deterministic manifests for review
when the native schemas changed, and `--manual-router-search` serves read-only
catalog searches as JSONL on stdin/stdout. Import traces only from an explicitly
approved file, with `--staging` pointing into agotrain's ignored
`training/trace_staging/` area. The importer's `--staging` has no default: it
is required together with `--input`, and it names the directory that receives
the sanitized rows (`traces_staged.jsonl`) and the import report
(`trace_import_report.json`).

Set `AURAGO_TRAINING_DIR` to an **absolute** path to `agotrain/training` to run the
four exporter integration tests and validate Layerling against the real training
contracts. The four are `TestKaggleCuratedFixturesMatchSDKWireContracts`,
`TestCurrentCatalogTrainingCoverage`,
`TestManualRouterCanonicalBindingsAndSources` and
`TestManualRouterSearchHonorsExplicitEmptyAndAllowedFamilies`. Without that
variable, only those four cross-repository tests skip; Layerling still validates
its local operation fixture, and exporter unit tests and importer privacy tests
still run. Invalid explicit paths fail, never skip.

The Training Dataset Gates workflow always sets this variable, checks out the
exact agotrain commit in `.github/agotrain-revision`, and verifies regeneration
against the candidate AuraGo code. agotrain's own CI checks the exact AuraGo
commit in its `aurago-revision`. Both use ordinary read-only public checkouts.

For a tool change, publish the reviewed AuraGo code candidate first. Point
agotrain's `aurago-revision` at that candidate, reconcile its curated contracts,
regenerate and independently validate the pack, then publish the training commit.
Finally update only `.github/agotrain-revision` here and rerun both gates. Merge
agotrain before AuraGo, retaining both exact pins and commit histories. These
sequential pins avoid circular commit IDs; there is no submodule or automatic
cross-repository push.

The synthetic pack contains 5,600 rows, including DE/EN direct coverage for every
operation and selector-free tool, at least 500 multi-call scenarios and all negative
cases. The Store expansion adds 30 rows to retain paired coverage and 712 multi-call
scenarios at 1,569 operation/selector-free fixtures; the exporter's budget formula
yields 3,138 direct and 712 multi rows for that operation count. Review the fixed
budget before catalog growth would reduce those minima.

## Migration and retained material

The extraction preserves the `training/` layout in agotrain and records the
original AuraGo commit in `origin.json`. The new repo starts with a reviewed
snapshot. AuraGo history is retained without rewriting or force-pushing; old
clones still contain historical dataset blobs.

Only tracked source and synthetic data moved. Existing ignored local models,
environments, trace staging, reports and private cost ledgers were left in their
original locations. They must never be swept into the new public repository.
Migration grants no permission for paid generation or GPU/RunPod execution.

Known Python advisories belong to agotrain's `SECURITY.md`. Relocation does not
patch vulnerable packages; do not dismiss their alerts as fixed. Neither local
CPU checks nor CI success establishes GPU compatibility.
