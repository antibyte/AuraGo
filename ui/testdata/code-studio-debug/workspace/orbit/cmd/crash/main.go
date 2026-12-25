// Command crash writes to a nil map.
package main

import "fmt"

func register(seen map[string]int, id string) {
	seen[id]++ // panics
}

func main() {
	fmt.Println("before the crash")
	register(nil, "hubble")
}
