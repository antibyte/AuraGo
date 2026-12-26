package server

import (
	"encoding/json"
	"fmt"
)

// codeStudioAIDiagnostic is a problem the editor shows for the selection: a plain sentence
// or an object with message, line, severity and source.
type codeStudioAIDiagnostic struct {
	Message  codeStudioAIText   `json:"message"`
	Line     codeStudioAINumber `json:"line"`
	Severity codeStudioAIText   `json:"severity"`
	Source   codeStudioAIText   `json:"source"`
}

func (d *codeStudioAIDiagnostic) UnmarshalJSON(data []byte) error {
	if json.Unmarshal(data, &d.Message) == nil {
		return nil
	}
	type plain codeStudioAIDiagnostic
	return json.Unmarshal(data, (*plain)(d))
}

func (d codeStudioAIDiagnostic) String() string {
	text := codeStudioOneLine(string(d.Message), 300)
	if d.Severity != "" {
		text = codeStudioOneLine(string(d.Severity), 20) + ": " + text
	}
	if d.Line > 0 {
		text = fmt.Sprintf("line %d, %s", d.Line, text)
	}
	if d.Source != "" {
		text += " (" + codeStudioOneLine(string(d.Source), 60) + ")"
	}
	return text
}
