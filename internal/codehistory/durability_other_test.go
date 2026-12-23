//go:build !linux

package codehistory

func unsyncedPages(string) (uint64, bool) { return 0, false }
