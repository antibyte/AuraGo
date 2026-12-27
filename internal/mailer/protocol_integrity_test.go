package mailer

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/smtp"
	"strings"
	"testing"
	"time"

	"github.com/emersion/go-imap"
	imapclient "github.com/emersion/go-imap/client"
)

func TestIMAPMoveAndExpungeAreUIDScoped(t *testing.T) {
	for _, mode := range []string{"mapped", "no-mapping", "ambiguous", "unsupported"} {
		t.Run(mode, func(t *testing.T) {
			local, remote := net.Pipe()
			defer local.Close()
			_ = remote.SetDeadline(time.Now().Add(5 * time.Second))
			done := make(chan error, 1)
			go func() {
				defer remote.Close()
				caps := "IMAP4rev1 MOVE UIDPLUS"
				if mode == "unsupported" {
					caps = "IMAP4rev1"
				}
				_, err := fmt.Fprintf(remote, "* PREAUTH [CAPABILITY %s] fixture\r\n", caps)
				reader := bufio.NewReader(remote)
				for err == nil {
					var line string
					line, err = reader.ReadString('\n')
					if err != nil {
						break
					}
					tag, cmd, _ := strings.Cut(strings.TrimSpace(line), " ")
					reply := ""
					switch {
					case cmd == "CAPABILITY":
						reply = "* CAPABILITY " + caps + "\r\n"
					case strings.HasPrefix(cmd, "SELECT "):
						reply = "* 3 EXISTS\r\n* OK [UIDVALIDITY 7] generation\r\n"
					case strings.HasPrefix(cmd, "UID FETCH 12 "):
						reply = strings.Repeat("* 1 FETCH (UID 12 FLAGS ())\r\n", 8)
					case cmd == "UID MOVE 12 Archive" || cmd == "UID MOVE 12 \"Archive\"":
						if mode == "mapped" {
							reply = "* OK [COPYUID 7 12 31] moved\r\n"
						}
						if mode == "ambiguous" {
							reply = "* OK [COPYUID 7 12 31:32] moved\r\n"
						}
					case strings.HasPrefix(cmd, "UID STORE 31 +FLAGS.SILENT"):
					case cmd == "UID EXPUNGE 31":
						reply = "* 2 EXPUNGE\r\n"
					case strings.HasPrefix(cmd, "UID SEARCH ") && strings.Contains(cmd, "UID 31"):
						reply = "* SEARCH\r\n"
					case cmd == "LOGOUT":
						_, _ = fmt.Fprintf(remote, "* BYE done\r\n%s OK complete\r\n", tag)
						done <- nil
						return
					default:
						done <- fmt.Errorf("unexpected IMAP command %q", cmd)
						return
					}
					_, err = fmt.Fprintf(remote, "%s%s OK complete\r\n", reply, tag)
				}
				done <- err
			}()
			c, err := imapclient.New(local)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = c.Select("INBOX", false); err != nil {
				t.Fatal(err)
			}
			one := new(imap.SeqSet)
			one.AddNum(12)
			msgs, err := fetchIMAP(c, one, []imap.FetchItem{imap.FetchUid, imap.FetchFlags})
			if err != nil || len(msgs) != 1 {
				t.Fatalf("duplicate FETCH not drained: %v (%d)", err, len(msgs))
			}
			var mapping string
			moveErr := moveIMAP(c, one, 12, "Archive", &mapping)
			target := new(imap.SeqSet)
			target.AddNum(31)
			deleteErr := deleteIMAP(c, target)
			if mode == "unsupported" {
				if !errors.Is(moveErr, ErrCapability) || !errors.Is(deleteErr, ErrCapability) {
					t.Errorf("unsafe fallback: %v %v", moveErr, deleteErr)
				}
			} else {
				want := "pending"
				if mode == "mapped" {
					want = imapRemoteID(7, 31)
				}
				if mapping != want || moveErr != nil || deleteErr != nil {
					t.Errorf("move=%s, want=%s: %v %v", mapping, want, moveErr, deleteErr)
				}
			}
			_ = c.Logout()
			if err := <-done; err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestIMAPMoveRetiresSourceAndSuppressesDuplicateArrival(t *testing.T) {
	for _, mapping := range []string{"7:31", "pending"} {
		t.Run(strings.ReplaceAll(mapping, ":", "-"), func(t *testing.T) {
			ctx := context.Background()
			a := Account{ID: "email:move", Source: "email", Protocol: "imap", Capabilities: []string{"read", "move", "delete"}}
			adapter := &auditThreadAdapter{moveTo: mapping}
			s, store := newCoreTestService(t, a, adapter)
			if err := s.UpdateSettings(ctx, Settings{Enabled: true}); err != nil {
				t.Fatal(err)
			}
			if err := store.PutFolders(ctx, a.ID, []Folder{{ID: "inbox", Kind: "inbox"}, {ID: "archive", Kind: "archive"}}); err != nil {
				t.Fatal(err)
			}
			for _, folder := range []string{"inbox", "archive"} {
				if err := store.SetCursorValidity(ctx, a.ID, folder, 7); err != nil {
					t.Fatal(err)
				}
				if err := store.SetCursor(ctx, a.ID, folder, "previous"); err != nil {
					t.Fatal(err)
				}
			}
			original := Message{AccountID: a.ID, FolderID: "inbox", RemoteID: "7:12", MessageID: "<original@example.test>", Subject: "keep", Text: "cached", SnoozedUntil: time.Now().Add(time.Hour)}
			rows, err := store.PutMessages(ctx, []Message{original, {AccountID: a.ID, FolderID: "archive", RemoteID: "7:12", Subject: "unrelated"}})
			if err != nil {
				t.Fatal(err)
			}
			if err = s.Mutate(ctx, rows[0].ID, Mutation{Kind: MutationMove, DestinationFolderID: "archive"}); err != nil {
				t.Fatal(err)
			}
			cur, err := store.GetMessage(ctx, rows[0].ID)
			if err != nil || cur.FolderID != "archive" || !strings.HasPrefix(cur.RemoteID, mapping) || cur.SnoozedUntil.IsZero() {
				t.Fatal(cur.RemoteID, err)
			}
			if mapping == "pending" {
				if err = s.Mutate(ctx, cur.ID, Mutation{Kind: MutationDelete}); !errors.Is(err, ErrConflict) || adapter.mutates != 1 {
					t.Fatal("stale follow-up reached provider", err)
				}
				for _, folder := range []string{"inbox", "archive"} {
					if cursor, err := store.Cursor(ctx, a.ID, folder); err != nil || cursor != "" {
						t.Fatal("stale cursor", cursor, err)
					}
					if active, err := store.RemoteSnapshotActive(ctx, a.ID, folder); err != nil || !active {
						t.Fatal("missing snapshot", err)
					}
				}
			}
			original.FolderID = "archive"
			original.RemoteID = "7:31"
			original.SnoozedUntil = time.Time{}
			created, err := store.PutMessages(ctx, []Message{original})
			if err != nil || len(created) != 0 {
				t.Fatal("MOVE treated as new arrival", err, len(created))
			}
			if mapping == "7:31" {
				if got, err := store.GetMessage(ctx, cur.ID); err != nil || got.ID != cur.ID || got.SnoozedUntil.IsZero() {
					t.Fatal("lost mapped identity", err)
				}
			}
			other, err := store.GetMessage(ctx, rows[1].ID)
			if err != nil || other.Subject != "unrelated" || other.RemoteID != "7:12" {
				t.Fatal("reused UID modified", err)
			}
		})
	}
}

func TestProtocolFolderAndAuthenticationContracts(t *testing.T) {
	if specialUseKind(&imap.MailboxInfo{Name: "Enviados", Attributes: []string{"\\Sent"}}) != "sent" {
		t.Fatal("missing special-use")
	}
	cfg := TransportConfig{Username: "user", Password: "fixture", IMAPHost: "mail.example.test", SMTPHost: "other.example.test"}
	if smtpPassword(cfg) != "" {
		t.Fatal("receive password crossed hosts")
	}
	cfg.SMTPHost = cfg.IMAPHost
	if smtpPassword(cfg) != cfg.Password {
		t.Fatal("same-host credential missing")
	}
	auth := smtpAuthentication("login", cfg.Username, cfg.Password, cfg.SMTPHost)
	server := &smtp.ServerInfo{Name: cfg.SMTPHost}
	if _, _, err := auth.Start(server); err == nil {
		t.Fatal("LOGIN without TLS")
	}
	server.TLS = true
	if method, _, err := auth.Start(server); err != nil || method != "LOGIN" {
		t.Fatal(method, err)
	}
	for _, want := range []string{cfg.Username, cfg.Password} {
		got, err := auth.Next(nil, true)
		if err != nil || string(got) != want {
			t.Fatal("LOGIN sequence", err)
		}
	}
}

func TestPOP3OversizedOneDoesNotBlockLaterMail(t *testing.T) {
	a, cmds, done := newPOP3Fixture(t, [][]byte{make([]byte, maxPOP3MessageBytes+1), []byte("Subject: Next\r\n\r\nbody\r\n")}, true, nil)
	page, err := a.Sync(context.Background(), "", "")
	if err != nil || len(page.Messages) != 2 || page.Messages[0].ReadError != "message_too_large" || page.Messages[1].Subject != "Next" {
		t.Fatalf("oversized mail blocked sync: %v, count %d", err, len(page.Messages))
	}
	if err := <-done; err != nil && !errors.Is(err, io.EOF) {
		t.Fatal(err)
	}
	for _, cmd := range drainCommands(cmds) {
		if cmd == "RETR 1" {
			t.Fatal("oversized POP3 mail downloaded")
		}
	}
}
