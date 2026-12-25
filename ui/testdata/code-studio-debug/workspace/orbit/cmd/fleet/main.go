// Command fleet has 1,200 goroutines and values of every size.
package main

import (
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
)

type satellite struct {
	ID     string
	Passes []int
	Next   *satellite
}

func main() {
	var started, done sync.WaitGroup
	release := make(chan struct{})
	for range 1200 {
		started.Add(1)
		done.Go(func() {
			started.Done()
			<-release
		})
	}
	started.Wait()
	numbers := make([]int, 10_000)
	for i := range numbers {
		numbers[i] = i * i
	}
	altitudes := map[string]float64{"hubble": 535, "iss": 418}
	first := satellite{ID: "hubble", Passes: []int{1, 2, 3}, Next: &satellite{ID: "iss"}}
	text := strings.Repeat("orbit ", 2000)
	seen := time.Date(2026, 12, 24, 18, 42, 11, 0, time.UTC)
	var problem error = errors.New("no signal")
	count := 1
	fmt.Println("ready", count) // stop here
	count++
	fmt.Println(len(numbers), altitudes["iss"], first.Next.ID, len(text), seen.Year(), problem, count)
	close(release)
	done.Wait()
}
