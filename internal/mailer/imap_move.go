package mailer

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/emersion/go-imap"
	imapclient "github.com/emersion/go-imap/client"
	"github.com/emersion/go-imap/commands"
	"github.com/emersion/go-imap/responses"
)

type moveMapping struct {
	source    uint32
	remote    string
	ambiguous bool
}

func (m *moveMapping) Handle(resp imap.Resp) error {
	status, ok := resp.(*imap.StatusResp)
	if !ok || status.Type != imap.StatusRespOk || status.Code != "COPYUID" {
		return responses.ErrUnhandled
	}
	if len(status.Arguments) != 3 {
		m.ambiguous = true
		return nil
	}
	var values [3]uint32
	for i, v := range status.Arguments {
		n, err := strconv.ParseUint(fmt.Sprint(v), 10, 32)
		if err != nil || n == 0 {
			m.ambiguous = true
			return nil
		}
		values[i] = uint32(n)
	}
	dest := imapRemoteID(values[0], values[2])
	if values[1] != m.source || m.remote != "" && m.remote != dest {
		m.ambiguous = true
	}
	m.remote = dest
	return nil
}

func moveIMAP(c *imapclient.Client, set *imap.SeqSet, uid uint32, dest string, result *string) error {
	// UidMove falls back to mailbox-wide EXPUNGE on older servers.
	supported, err := c.Support("MOVE")
	if err != nil {
		return err
	}
	if !supported {
		return fmt.Errorf("%w: server lacks safe IMAP MOVE", ErrCapability)
	}
	mapping := &moveMapping{source: uid}
	status, err := c.Execute(&commands.Uid{Cmd: &commands.Move{SeqSet: set, Mailbox: dest}}, mapping)
	if err != nil {
		return err
	}
	if err = status.Err(); err != nil {
		return err
	}
	_ = mapping.Handle(status)
	if result != nil {
		*result = "pending"
		if !mapping.ambiguous && mapping.remote != "" {
			*result = mapping.remote
		}
	}
	return nil
}

func deleteIMAP(c *imapclient.Client, set *imap.SeqSet) error {
	supported, err := c.Support("UIDPLUS")
	if err != nil {
		return err
	}
	if !supported {
		return fmt.Errorf("%w: server lacks UID EXPUNGE", ErrCapability)
	}
	if err = c.UidStore(set, imap.FormatFlagsOp(imap.AddFlags, true), []interface{}{imap.DeletedFlag}, nil); err != nil {
		return err
	}
	status, err := c.Execute(&commands.Uid{Cmd: &imap.Command{Name: "EXPUNGE", Arguments: []interface{}{set}}}, nil)
	if err != nil {
		return err
	}
	if err = status.Err(); err != nil {
		return err
	}
	criteria := imap.NewSearchCriteria()
	criteria.Uid = set
	remaining, err := c.UidSearch(criteria)
	if err != nil {
		return err
	}
	if len(remaining) != 0 {
		return ErrConflict
	}
	return nil
}

func specialUseKind(info *imap.MailboxInfo) string {
	for _, attr := range info.Attributes {
		switch strings.ToLower(attr) {
		case "\\sent", "\\drafts", "\\trash", "\\junk", "\\archive", "\\all":
			return strings.ToLower(attr[1:])
		}
	}
	return imapFolderKind(info.Name)
}

// Drain through the final command response even on duplicate FETCH updates.
func fetchIMAP(c *imapclient.Client, set *imap.SeqSet, items []imap.FetchItem) ([]*imap.Message, error) {
	ch := make(chan *imap.Message)
	done := make(chan error, 1)
	go func() { done <- c.UidFetch(set, items, ch) }()
	var messages []*imap.Message
	positions := map[uint32]int{}
	for m := range ch {
		if m == nil || m.Uid == 0 || !set.Contains(m.Uid) {
			continue
		}
		if i, ok := positions[m.Uid]; ok {
			if len(m.Body) > len(messages[i].Body) {
				messages[i] = m
			}
			continue
		}
		positions[m.Uid] = len(messages)
		messages = append(messages, m)
	}
	return messages, <-done
}
