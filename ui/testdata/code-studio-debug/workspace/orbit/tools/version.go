//go:build ignore || extra

// A file that is a program of its own: go run tools/version.go
package main

import "fmt"

var version = "none"

func main() {
	fmt.Println("version", version) // stop here
}
