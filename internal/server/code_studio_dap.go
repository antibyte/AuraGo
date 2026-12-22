package server

import "net/http"

// Debug adapter bridge of Code Studio: one DAP message per text frame.

// handleDAP is GET /api/code-studio/dap?adapter=&session=&parent=, a WebSocket.
func (h codeStudioHandlers) handleDAP(w http.ResponseWriter, r *http.Request) {
	done, ok := h.permitSocket(w, r)
	if !ok {
		return
	}
	defer done()
	writeCodeStudioNotAvailable(w)
}
