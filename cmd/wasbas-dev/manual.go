package main

import (
	"fmt"
	"io"

	"aurago/internal/wasbas/manual/manualdata"
)

func init() {
	register("reference", "(no arguments; prints the language reference as JSON)", cmdReference)
	register("diagnostics", "(no arguments; prints the diagnostic catalog and the runtime errors as JSON)", cmdDiagnostics)
}

// cmdReference prints manualdata.ReferenceJSON() followed by one newline.
func cmdReference(args []string, stdout, stderr io.Writer) int {
	if len(args) != 0 {
		fmt.Fprintln(stderr, "wasbas-dev reference: takes no arguments")
		return exitUsage
	}
	return printDocument(stdout, stderr, manualdata.ReferenceJSON())
}

// cmdDiagnostics prints manualdata.DiagnosticsJSON() followed by one newline.
func cmdDiagnostics(args []string, stdout, stderr io.Writer) int {
	if len(args) != 0 {
		fmt.Fprintln(stderr, "wasbas-dev diagnostics: takes no arguments")
		return exitUsage
	}
	body, err := manualdata.DiagnosticsJSON()
	if err != nil {
		fmt.Fprintf(stderr, "wasbas-dev diagnostics: %v\n", err)
		return exitInternal
	}
	return printDocument(stdout, stderr, body)
}

// printDocument writes body and exactly one newline. It copies body so the
// shared reference bytes are never appended to.
func printDocument(stdout, stderr io.Writer, body []byte) int {
	out := make([]byte, 0, len(body)+1)
	out = append(out, body...)
	out = append(out, '\n')
	if _, err := stdout.Write(out); err != nil {
		fmt.Fprintf(stderr, "wasbas-dev: %v\n", err)
		return exitInternal
	}
	return exitOK
}
