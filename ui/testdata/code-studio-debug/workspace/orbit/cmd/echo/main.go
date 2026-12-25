// Command echo reads its input to the end.
package main

import (
	"bufio"
	"fmt"
	"os"
)

func main() {
	fmt.Print("Your name? ")
	lines := bufio.NewScanner(os.Stdin)
	for lines.Scan() {
		fmt.Println("hello", lines.Text())
	}
	fmt.Println("end of the input:", lines.Err())
}
