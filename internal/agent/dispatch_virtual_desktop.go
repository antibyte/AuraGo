package agent

import "strings"

// desktopOpenOperations are the virtual desktop operations that open a
// window. A run may forbid them for every step but its finish step.
var desktopOpenOperations = map[string]bool{
	"open_app":    true,
	"open_in_app": true,
}

// DesktopOpenGate is implemented by a run broker that forbids opening
// desktop apps for one dispatch. A refused open returns an error instead of
// the success a run without windows cannot honor.
type DesktopOpenGate interface {
	AllowsDesktopOpen() bool
}

// virtualDesktopOpenRefusal refuses an open operation when the run's broker
// forbids opening desktop apps. The tool would report the window as opened
// although the run drops the event, so the model gets the real answer.
func virtualDesktopOpenRefusal(dc *DispatchContext, operation string) string {
	if dc == nil {
		return ""
	}
	gate, ok := dc.Broker.(DesktopOpenGate)
	if !ok || gate.AllowsDesktopOpen() {
		return ""
	}
	if !desktopOpenOperations[strings.ToLower(strings.TrimSpace(operation))] {
		return ""
	}
	return `Tool Output: {"status":"error","message":"this step may not open desktop apps. Only the finish step opens the result. Leave the open operation out and describe the result in prose."}`
}
