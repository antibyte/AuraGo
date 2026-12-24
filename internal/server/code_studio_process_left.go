package server

import (
	"cmp"
	"fmt"
)

const (
	codeStudioLeftOtherUser = "other_user"
	codeStudioLeftDevice    = "device"
)

// codeStudioLeft is what is still running of a group after its end; the zero value is nothing.
type codeStudioLeft struct {
	Count int `json:"count"`
	// Why is codeStudioLeftOtherUser or codeStudioLeftDevice, or empty when nobody knows.
	Why string `json:"why,omitempty"`
}

func (left codeStudioLeft) and(other codeStudioLeft) codeStudioLeft {
	return codeStudioLeft{left.Count + other.Count, cmp.Or(left.Why, other.Why)}
}

// text explains to the user why something of program is still running.
func (left codeStudioLeft) text(program string) string {
	if left.Count == 0 {
		return ""
	}
	subject := "1 process of " + program + " is"
	if left.Count > 1 {
		subject = fmt.Sprintf("%d processes of %s are", left.Count, program)
	}
	why := "The attempt to end it has failed."
	switch left.Why {
	case codeStudioLeftOtherUser:
		why = "AuraGo is not allowed to end what belongs to another user, for example after sudo."
	case codeStudioLeftDevice:
		why = "A disk or a network share does not answer, and a program that waits for it cannot be ended."
	}
	return subject + " still running. " + why
}
