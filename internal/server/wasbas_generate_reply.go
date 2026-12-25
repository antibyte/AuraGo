package server

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"aurago/internal/security"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/service"
)

type wasbasDraftReply struct {
	draft    *wasbasDraft
	code     string
	feedback string
}

func (files wasbasDraftFiles) repair(code, hint string) wasbasDraftReply {
	var b strings.Builder
	b.WriteString("\nCorrect the draft with file_editor and finish, or replace the entry with complete BASIC. Preserve the editor choices.\n")
	for _, f := range files {
		fmt.Fprintf(&b, "Draft %s:\n%s\n", f.Path, security.IsolateSourceData(f.Text))
	}
	b.WriteString("Compiler diagnostics and requirements:\n" + security.IsolateExternalData(hint))
	return wasbasDraftReply{code: code, feedback: b.String()}
}

// A plain answer and a tool-built project use the same validation boundary.
// A check may return diagnostics but only a successful submission can be opened.
func (files *wasbasDraftFiles) respond(ctx context.Context, raw string, r wasbasRequirements, tool *wasbasAssetTool, live *wasbasGenerationStream) wasbasDraftReply {
	batch, isTool, err := wasbasToolResponse(raw)
	var feedback string
	if isTool {
		before := slices.Clone(*files)
		if err == nil {
			feedback, err = files.run(batch)
		}
		if err != nil {
			return files.repair("invalid_output", "Draft tools failed. No changes applied. "+err.Error())
		}
		// Model calls are stateless. Return recent edits with the next set of
		// diagnostics, but respect explicit read ranges and never truncate code.
		includeEdits := !batch.Finish && !slices.ContainsFunc(batch.Ops, func(op wasbasDraftOp) bool {
			return op.Operation == "filesystem.read_file"
		})
		remaining := 16 << 10
		for _, f := range *files {
			if slices.Contains(before, f) {
				continue
			}
			if live != nil {
				live.send(wasbasGenerationEvent{Type: "file", Path: f.Path, Text: f.Text})
			}
			if includeEdits {
				if len(f.Text) <= remaining {
					feedback += "\nUpdated " + f.Path + ":\n" + security.IsolateSourceData(f.Text)
					remaining -= len(f.Text)
				} else {
					feedback += "\nUse filesystem.read_file with line bounds to inspect " + f.Path + "."
				}
			}
		}
		if !batch.Finish && batch.Ops[len(batch.Ops)-1].Operation != "wasbas.check" {
			return wasbasDraftReply{feedback: feedback + "\nContinue the draft. Submit the finished program with finish=true."}
		}
	} else {
		src := wasbasGeneratedSource(raw)
		if src == "" || files.put(wasbasEntry, src) != nil {
			return wasbasDraftReply{code: "invalid_output"}
		}
	}
	if live != nil {
		live.send(wasbasGenerationEvent{Type: "checking"})
	}
	if len(*files) == 0 || (*files)[0].Path != wasbasEntry || wasbasGeneratedSource((*files)[0].Text) == "" {
		return files.repair("invalid_output", "The draft needs a non-empty src/main.bas entry.")
	}
	p, err := service.Project(*files, wasbasEntry)
	if err != nil {
		return files.repair("invalid_output", "Check the draft files and module paths.")
	}
	build := service.Build(ctx, p, ir.ProfileIDERun)
	var problems strings.Builder
	if !build.OK {
		for _, d := range build.Diagnostics {
			if d.Severity == "error" {
				fmt.Fprintf(&problems, "%s %s line %d: %.240s\n", d.Code, d.File, d.Range.Start.Line, d.Message)
				if problems.Len() >= 1600 {
					break
				}
			}
		}
	}
	code, hint := "invalid_output", problems.String()
	if build.OK {
		code, hint = r.verify(ctx, p, build.Imports, tool)
	}
	if isTool && !batch.Finish {
		report := "Build and editor requirements OK. Submit with {\"wasbas_tools\":[],\"finish\":true} when ready."
		if code != "" {
			report = "Compiler diagnostics and requirements:\n" + security.IsolateExternalData(hint)
		}
		return wasbasDraftReply{feedback: feedback + "\n" + report}
	}
	if code != "" {
		return files.repair(code, hint)
	}
	var source strings.Builder
	for _, f := range *files {
		source.WriteString(f.Text)
		source.WriteByte('\n')
	}
	assets, err := tool.collect(source.String())
	if err != nil {
		return wasbasDraftReply{code: "asset_failed"}
	}
	if r.needsAssets() && len(assets) == 0 {
		return files.repair("assets_mismatch", "Load an exact literal path from the asset results.")
	}
	draft := &wasbasDraft{Source: (*files)[0].Text, Review: wasbasReviewImports(build.Imports), Assets: assets}
	if len(*files) > 1 {
		draft.Files = *files
	}
	return wasbasDraftReply{draft: draft}
}
