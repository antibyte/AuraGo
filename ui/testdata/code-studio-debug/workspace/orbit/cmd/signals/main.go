// Command signals calls a function again and again, at most for a minute.
package main

import (
	"fmt"
	"time"
)

func receive(n int) int {
	twice := n * 2
	return twice // stop here
}

func main() {
	total := 0
	for n := 1; n <= 1200; n++ {
		total += receive(n)
		time.Sleep(50 * time.Millisecond) // pause here
	}
	fmt.Println("total", total)
}
