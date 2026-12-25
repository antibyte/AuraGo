// Command serve needs its port for itself.
package main

import (
	"fmt"
	"net"
	"net/http"
	"os"
	"time"
)

func main() {
	listener, err := net.Listen("tcp", "127.0.0.1:8123")
	if err != nil {
		fmt.Println("the port is taken")
		os.Exit(1)
	}
	go http.Serve(listener, http.NotFoundHandler())
	fmt.Println("orbit on http://localhost:8123")
	for {
		time.Sleep(20 * time.Millisecond) // stop here
	}
}
