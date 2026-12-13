// Command wasbas-server serves a single operator-approved WasBas archive.
package main

import (
	"crypto/tls"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"aurago/internal/wbapp"
	"aurago/internal/wbserver"
	"golang.org/x/term"
)

func main() {
	if e := run(os.Args[1:]); e != nil {
		fmt.Fprintln(os.Stderr, e)
		os.Exit(1)
	}
}
func read(name string, limit int64) ([]byte, error) {
	f, e := os.Open(name)
	if e != nil {
		return nil, e
	}
	defer f.Close()
	b, e := io.ReadAll(io.LimitReader(f, limit+1))
	if int64(len(b)) > limit {
		return nil, errors.New("file too large")
	}
	return b, e
}
func run(args []string) error {
	exe, e := os.Executable()
	if e != nil {
		return e
	}
	fs := flag.NewFlagSet("wasbas-server", flag.ContinueOnError)
	check := fs.Bool("check-config", false, "validate configuration, credentials and archive without listening")
	base := fs.String("dir", filepath.Dir(exe), "application directory")
	if e = fs.Parse(args); e != nil {
		return e
	}
	dir, e := filepath.Abs(*base)
	if e != nil {
		return e
	}
	data := filepath.Join(dir, ".wasbas-state")
	if fs.NArg() > 0 {
		verb := fs.Arg(1)
		if *check || fs.NArg() != 3 || fs.Arg(0) != "user" || verb != "add" && verb != "password" && verb != "remove" {
			return errors.New("usage: wasbas-server user add|password|remove NAME")
		}
		var password []byte
		if verb != "remove" {
			fmt.Print("Password: ")
			password, e = term.ReadPassword(int(os.Stdin.Fd()))
			fmt.Println()
			if e != nil {
				return e
			}
			defer clear(password)
		}
		return wbserver.User(data, verb, fs.Arg(2), password)
	}
	file := filepath.Join(dir, "wasbas.yaml")
	if !*check {
		f, e := os.OpenFile(file, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
		if e == nil {
			_, err := f.Write(wbserver.Template)
			if err == nil {
				err = f.Sync()
			}
			closeErr := f.Close()
			if err != nil || closeErr != nil {
				return errors.New("could not write configuration")
			}
			fmt.Println("Review wasbas.yaml. Compare app.wbpack with the SHA-256 shown in the IDE, set package_sha256 and setup_complete, create an account with user add NAME, then run --check-config. No listener started.")
			return nil
		}
		if !os.IsExist(e) {
			return e
		}
	}
	raw, e := read(file, 128<<10)
	if e != nil {
		return e
	}
	c, e := wbserver.Parse(raw)
	if e != nil {
		return e
	}
	archive, e := read(filepath.Join(dir, "app.wbpack"), wbapp.MaxArchive)
	if e != nil {
		return e
	}
	p, e := wbapp.LoadPackage(archive, c.Hash)
	if e != nil {
		return errors.New("unapproved or invalid app.wbpack")
	}
	if e = c.Validate(p); e != nil {
		return e
	}
	if c.Server.Cert != "" {
		for _, p := range []*string{&c.Server.Cert, &c.Server.Key} {
			if !filepath.IsAbs(*p) {
				*p = filepath.Join(dir, *p)
			}
		}
		if _, e = tls.LoadX509KeyPair(c.Server.Cert, c.Server.Key); e != nil {
			return e
		}
	}
	if *check {
		fmt.Println("Configuration and package verified.")
		return nil
	}
	h, e := wbserver.New(c, p, data)
	if e != nil {
		return e
	}
	defer h.Close()
	return h.Listen()
}
