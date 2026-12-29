package ui

import (
	"encoding/json"
	"sort"
	"testing"

	"aurago/internal/agent"
	"aurago/internal/flows"
)

// TestDesktopEasyDragLocalizedDynamicSearchBrowser builds the same optional tool
// schemas that feed the live Flow catalog, then searches them in the German palette.
// It catches aliases attached to the wrong tool and localized operation searches that
// do not preserve the selected operation.
func TestDesktopEasyDragLocalizedDynamicSearchBrowser(t *testing.T) {
	flags := agent.ToolFeatureFlags{
		VirtualDesktopEnabled:   true,
		VirtualComputersEnabled: true,
		PackageManagerEnabled:   true,
		ThreeDPrinterEnabled:    true,
	}
	schemas := agent.BuildNativeToolSchemas("", nil, flags, nil)
	wantNames := map[string]bool{
		"virtual_computers":           true,
		"virtual_desktop_app_install": true,
		"virtual_desktop_apps":        true,
		"virtual_desktop_files":       true,
		"virtual_desktop_widgets":     true,
		"package_manager":             true,
		"three_d_printer":             true,
	}
	generic := make([]flows.GenericTool, 0, len(wantNames))
	for _, schema := range schemas {
		if schema.Function == nil || !wantNames[schema.Function.Name] {
			continue
		}
		encoded, err := json.Marshal(schema.Function.Parameters)
		if err != nil {
			t.Fatalf("encode %s schema: %v", schema.Function.Name, err)
		}
		var params map[string]any
		if err := json.Unmarshal(encoded, &params); err != nil {
			t.Fatalf("decode %s schema: %v", schema.Function.Name, err)
		}
		generic = append(generic, flows.GenericTool{
			Name: schema.Function.Name, Description: schema.Function.Description,
			Category: "system", Schema: params,
		})
	}
	if len(generic) != len(wantNames) {
		t.Fatalf("enabled native schemas provided %d of %d expected dynamic tools", len(generic), len(wantNames))
	}
	reg := flows.NewRegistry()
	if got := flows.RefreshGenericTools(reg, generic, nil); got != len(wantNames) {
		t.Fatalf("flow catalog retained %d of %d expected dynamic tools", got, len(wantNames))
	}
	infos := flows.DescribeNodeTypes(reg, nil)
	actual := make([]flows.NodeTypeInfo, 0, len(wantNames))
	for _, info := range infos {
		if name := info.Tool; wantNames[name] {
			actual = append(actual, info)
			delete(wantNames, name)
		}
	}
	if len(wantNames) != 0 {
		t.Fatalf("flow catalog did not describe enabled tools: %v", wantNames)
	}
	encoded, err := json.Marshal(actual)
	if err != nil {
		t.Fatal(err)
	}

	s := startEasyDragSmokeWith(t, easyDragSmokeOptions{})
	p := s.page
	s.wait(`()=>document.querySelectorAll('.ed-flow-card').length===1`)
	p.MustElement(".ed-flow-card h3").MustClick()
	s.wait(`()=>!!document.querySelector('.ed-palette-search')&&document.querySelectorAll('.ed-node').length===4`)
	if !p.MustEval(`()=>document.documentElement.lang==='de'&&window.t('easydrag.search_alias.virtual_desktop')!=='easydrag.search_alias.virtual_desktop'`).Bool() {
		t.Fatal("the browser fixture is not using the live German EasyDrag locale")
	}
	// Replace any fixture tool entries with the live-shape descriptions built above.
	p.MustEval(`()=>{const actual=` + string(encoded) + `;const ed=edFixture.editor();const byType=new Map(actual.map(info=>[info.type,info]));ed.catalog.list=ed.catalog.list.filter(info=>!byType.has(info.type)).concat(actual);for(const info of actual)ed.catalog.types.set(info.type,info);}`)
	p.MustEval(`()=>{const list=document.querySelector('.ed-palette-list');window.__edPaletteRenderCount=0;new MutationObserver(()=>window.__edPaletteRenderCount++).observe(list,{childList:true});}`)

	type result struct {
		Type  string `json:"type"`
		Param string `json:"param"`
		Value string `json:"value"`
	}
	search := func(query string) []result {
		t.Helper()
		p.MustEval(`()=>window.__edPaletteRenderBefore=window.__edPaletteRenderCount`)
		p.MustElement(".ed-palette-search").MustSelectAllText().MustInput(query)
		quotedQuery, _ := json.Marshal(query)
		s.wait(`()=>{const input=document.querySelector('.ed-palette-search');return input&&input.value===` + string(quotedQuery) + `&&window.__edPaletteRenderCount>window.__edPaletteRenderBefore}`)
		returnJSON := p.MustEval(`()=>JSON.stringify(Array.from(document.querySelectorAll('.ed-palette-list .ed-palette-item')).map(item=>({type:item.dataset.edType,param:item.dataset.edParam,value:item.dataset.edValue})))`).Str()
		var got []result
		if err := json.Unmarshal([]byte(returnJSON), &got); err != nil {
			t.Fatalf("decode palette results for %q: %v", query, err)
		}
		return got
	}
	checkTypes := func(query string, expected []string) []result {
		t.Helper()
		got := search(query)
		gotTypes := make([]string, len(got))
		for i := range got {
			gotTypes[i] = got[i].Type
		}
		want := append([]string(nil), expected...)
		sort.Strings(gotTypes)
		sort.Strings(want)
		if len(gotTypes) != len(want) {
			t.Fatalf("search %q returned %v, want %v", query, gotTypes, want)
		}
		for i := range want {
			if gotTypes[i] != want[i] {
				t.Fatalf("search %q returned %v, want %v", query, gotTypes, want)
			}
		}
		return got
	}
	virtualDesktop := []string{
		"tool.virtual_desktop_app_install",
		"tool.virtual_desktop_apps",
		"tool.virtual_desktop_files",
		"tool.virtual_desktop_widgets",
	}
	checkTypes("Virtueller Desktop", virtualDesktop)
	checkTypes("Virtuellen Desktop", virtualDesktop)
	checkTypes("Desktop Dateien", []string{"tool.virtual_desktop_files"})
	checkTypes("Paketmanager", []string{"tool.package_manager"})
	checkTypes("Virtuelle Computer", []string{"tool.virtual_computers"})
	printers := checkTypes("3D-Drucker auflisten", []string{"tool.three_d_printer"})
	if len(printers) != 1 || printers[0].Param != "operation" || printers[0].Value != "list_printers" {
		t.Fatalf("localized printer search did not preserve list_printers selection: %+v", printers)
	}
	// Repeat the same searches in Quick Add, whose candidate list and result selection
	// are produced through the normal trigger-port interaction.
	p.MustElement(`.ed-node[data-node-id="n_zeitplan"]`).MustHover()
	p.MustElement(`.ed-node[data-node-id="n_zeitplan"] [data-ed-port-add]`).MustClick()
	s.wait(`()=>!!document.querySelector('.ed-quick.is-open')&&!!document.querySelector('.ed-quick-search')`)
	p.MustEval(`()=>{const list=document.querySelector('.ed-quick-list');window.__edQuickRenderCount=0;new MutationObserver(()=>window.__edQuickRenderCount++).observe(list,{childList:true});}`)
	quickAdd := func(query string) []result {
		t.Helper()
		p.MustEval(`()=>window.__edQuickRenderBefore=window.__edQuickRenderCount`)
		p.MustElement(".ed-quick-search").MustSelectAllText().MustInput(query)
		quotedQuery, _ := json.Marshal(query)
		s.wait(`()=>{const input=document.querySelector('.ed-quick-search');return input&&input.value===` + string(quotedQuery) + `&&window.__edQuickRenderCount>window.__edQuickRenderBefore}`)
		returnJSON := p.MustEval(`()=>JSON.stringify(Array.from(document.querySelectorAll('.ed-quick [data-ed-index]')).map(item=>({type:item.dataset.edType,param:item.dataset.edParam,value:item.dataset.edValue})))`).Str()
		var got []result
		if err := json.Unmarshal([]byte(returnJSON), &got); err != nil {
			t.Fatalf("decode Quick Add results for %q: %v", query, err)
		}
		return got
	}
	checkQuickTypes := func(query string, expected []string) []result {
		t.Helper()
		got := quickAdd(query)
		gotTypes := make([]string, len(got))
		for i := range got {
			gotTypes[i] = got[i].Type
		}
		sort.Strings(gotTypes)
		want := append([]string(nil), expected...)
		sort.Strings(want)
		if len(gotTypes) != len(want) {
			t.Fatalf("Quick Add search %q returned %v, want %v", query, gotTypes, want)
		}
		for i := range want {
			if gotTypes[i] != want[i] {
				t.Fatalf("Quick Add search %q returned %v, want %v", query, gotTypes, want)
			}
		}
		return got
	}
	for _, query := range []string{"Virtueller Desktop", "Virtuellen Desktop"} {
		checkQuickTypes(query, virtualDesktop)
	}
	checkQuickTypes("Desktop Dateien", []string{"tool.virtual_desktop_files"})
	checkQuickTypes("Paketmanager", []string{"tool.package_manager"})
	checkQuickTypes("Virtuelle Computer", []string{"tool.virtual_computers"})
	quickPrinters := quickAdd("3D-Drucker auflisten")
	if len(quickPrinters) != 1 || quickPrinters[0].Type != "tool.three_d_printer" || quickPrinters[0].Param != "operation" || quickPrinters[0].Value != "list_printers" {
		t.Fatalf("Quick Add localized printer search did not select list_printers: %+v", quickPrinters)
	}
	s.failOnPageErrors("localized dynamic EasyDrag palette search")
}
