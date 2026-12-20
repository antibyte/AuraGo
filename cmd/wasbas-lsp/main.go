// Command wasbas-lsp is the WasBas language server. It speaks the Language
// Server Protocol over stdin and stdout for the WasBas project of the
// workspace it is started in; Code Studio runs it inside its container.
//
//	wasbas-lsp            serve one session on stdin and stdout
//	wasbas-lsp --version  print the version
//
// WASBAS_LSP_LOG=debug|info|warn|error sets the level of the stderr log
// (default warn). The log never contains document text.
package main

import (
	"context"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"strings"

	"aurago/internal/wasbas/lsp"
)

func main() {
	version := flag.Bool("version", false, "print the version and exit")
	flag.Parse()
	if *version {
		fmt.Println("wasbas-lsp " + lsp.Version)
		return
	}
	logger := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: logLevel(os.Getenv("WASBAS_LSP_LOG"))}))
	if err := lsp.Run(context.Background(), os.Stdin, os.Stdout, logger); err != nil {
		logger.Error("language server stopped", "error", err)
		os.Exit(1)
	}
}

// logLevel maps a WASBAS_LSP_LOG value to a slog level; anything unknown is warn.
func logLevel(name string) slog.Level {
	switch strings.ToLower(strings.TrimSpace(name)) {
	case "debug":
		return slog.LevelDebug
	case "info":
		return slog.LevelInfo
	case "error":
		return slog.LevelError
	}
	return slog.LevelWarn
}
