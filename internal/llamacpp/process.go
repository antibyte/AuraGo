package llamacpp

// Child owns a supervised llama-server process.
type Child struct {
	done chan struct{}
	kill func() error
	pid  int
	err  error
}

// Done closes when the child has exited and its resources have been reaped.
func (c *Child) Done() <-chan struct{} { return c.done }

// Kill requests termination of the child.
func (c *Child) Kill() error { return c.kill() }

// PID returns the child process ID.
func (c *Child) PID() int { return c.pid }
