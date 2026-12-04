package main

import (
	"context"
	"log"

	"aurago/internal/diskmanagement"
	"golang.org/x/sys/windows/svc"
)

func run(serve func(context.Context) error) error {
	return svc.Run(diskmanagement.ServiceName, windowsService{serve})
}

type windowsService struct{ serve func(context.Context) error }

func (s windowsService) Execute(_ []string, requests <-chan svc.ChangeRequest, status chan<- svc.Status) (bool, uint32) {
	status <- svc.Status{State: svc.StartPending}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- s.serve(ctx) }()
	status <- svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptShutdown}
	for {
		select {
		case err := <-done:
			if err != nil {
				log.Print(err)
				return true, 1
			}
			return false, 0
		case req := <-requests:
			switch req.Cmd {
			case svc.Interrogate:
				status <- req.CurrentStatus
			case svc.Stop, svc.Shutdown:
				status <- svc.Status{State: svc.StopPending, WaitHint: 35000}
				cancel()
			}
		}
	}
}
