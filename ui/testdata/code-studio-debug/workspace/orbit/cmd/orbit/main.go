// Command orbit stores a satellite, prints it and ends with code 3.
package main

import (
	"fmt"
	"os"
	"strings"

	"example.com/orbit/internal/store"
)

func main() {
	db, err := store.Open("orbit.db")
	if err != nil {
		os.Exit(1)
	}
	db.Put(store.Satellite{ID: "hubble", Name: "Hubble", Altitude: 535})
	name := strings.ToUpper("hubble") // into the standard library
	fmt.Println(name, len(db.List()), os.Args[1:], os.Getenv("ORBIT_MODE"))
	fmt.Fprintln(os.Stderr, "going down")
	os.Exit(3)
}
