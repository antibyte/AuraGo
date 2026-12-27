package ui

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/md5"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"unicode/utf16"

	"aurago/internal/credentials"
	"aurago/internal/desktop"
	"aurago/internal/inventory"
	"aurago/internal/security"

	"golang.org/x/crypto/md4"
)

// rdpSignIn is what the fake RDP server learned from one connection.
type rdpSignIn struct {
	user, domain string
	proofOK      bool
	err          error
}

// Exercise the shipped Quick Connect shell, including the ticket and password
// dialog. The test server deliberately declines each login after checking it.
func TestDesktopQuickConnectRDPPasswordRetryBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	db, err := inventory.InitDB(filepath.Join(t.TempDir(), "inventory.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := credentials.EnsureSchema(db); err != nil {
		t.Fatal(err)
	}
	vault, err := security.NewVault(strings.Repeat("1", 64), filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	const stored, typed = "fixture-stored", " fixture-ä<&> "
	if err := vault.WriteSecret("rdp-password", stored); err != nil {
		t.Fatal(err)
	}
	login := credentials.Record{Name: "Remote Login", Type: "login", Username: "localuser", PasswordVaultID: "rdp-password"}
	login.ID, err = credentials.Create(db, login)
	if err != nil {
		t.Fatal(err)
	}
	login, err = credentials.GetByID(db, login.ID)
	if err != nil {
		t.Fatal(err)
	}
	passwords, results := make(chan string, 3), make(chan rdpSignIn, 3)
	port := startFakeCredSSPServer(t, passwords, results)
	device := inventory.DeviceRecord{ID: "rdp", Name: "Linux", Type: "server", Protocol: "rdp", IPAddress: "127.0.0.1", Port: port, CredentialID: login.ID, Tags: []string{}}
	if err := inventory.AddDevice(db, device); err != nil {
		t.Fatal(err)
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	store := desktop.NewRDPTicketStore()
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/integrations/devices": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprintf(w, `{"devices":[{"id":"rdp","name":"Linux","protocol":"rdp","quick_connect":true,"ip_address":"127.0.0.1","port":%d,"credential_id":%q}]}`, port, login.ID)
		}),
		"/api/desktop/integrations/credentials": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode([]credentials.Record{login})
		}),
		"/api/desktop/integrations/credentials/": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			t.Errorf("a rejected login must not start a password update (%s)", r.Method)
			w.WriteHeader(http.StatusForbidden)
		}),
		"/api/desktop/rdp/ticket": desktop.HandleRDPTicket(db, vault, logger, store, func(*http.Request) bool { return true }, nil),
		"/api/desktop/rdp":        desktop.HandleRDPProxy(db, logger, store),
	}).CancelTimeout().Timeout(90 * time.Second)
	page.MustEval(`()=>{window.WebSocket=window.fixtureWebSocket; auditTest.openApp('quick-connect')}`)
	check := func(action, want string) {
		t.Helper()
		passwords <- want
		page.MustElement(action).MustClick()
		if want == typed {
			page.MustElement(".vd-qc-login input[type=password]").MustInput(typed)
			update := page.MustElement(".vd-qc-login input[type=checkbox]")
			if update.MustProperty("checked").Bool() {
				t.Fatal("updating the stored login must be opt-in")
			}
			update.MustClick()
			page.MustElement(`.vd-qc-login [data-action="ok"]`).MustClick()
		}
		select {
		case got := <-results:
			if got.err != nil || got.user != login.Username || got.domain != "" || !got.proofOK {
				t.Fatalf("%s: wrong RDP account or password (server error: %v)", action, got.err)
			}
		case <-time.After(20 * time.Second):
			t.Fatalf("%s: no sign-in received", action)
		}
		end := page.MustElement(".vd-qc-rdp-container .vd-qc-disconnected")
		if !end.MustHas(`[data-action="use-other-password"]`) {
			t.Fatalf("%s: password retry missing after rejection: %s", action, end.MustText())
		}
	}
	check(`[data-device-id="rdp"]`, stored)
	check(`[data-action="use-other-password"]`, typed)
	check(`.vd-qc-rdp-container [data-action="reconnect"]`, stored)
}

// Only this fixture accepts the retry. Drive the real shell with controlled
// connection events so we can inspect writes before and after acceptance.
func TestDesktopQuickConnectRDPPasswordUpdateBrowser(t *testing.T) {
	page := desktopAuditBrowserWithAPI(t, nil)
	page.MustSetViewport(390, 844, 1, true)
	page.MustEval(qcSessionHelpers)
	page.MustEval(`async()=>{
		const device={id:'rdp',name:'Office',protocol:'rdp',ip_address:'office.test',port:3389,quick_connect:true,credential_id:'login'};
		const login={id:'login',name:'Shared',type:'login',username:'LAB\\alice',host:'other.test',description:'Original',certificate_mode:'upload',has_password:true,updated_at:'v1'};
		const original=window.fetch;
		const test=window.rdpFixture={login,device,stored:'fixture-old',attempts:[],writes:[],fail:false};
		window.fetch=async (url,opts={})=>{
			if(url==='/api/desktop/integrations/devices?quick_connect=1')return Response.json([device]);
			if(url==='/api/desktop/integrations/credentials')return Response.json([login]);
			if(url==='/api/desktop/integrations/devices/rdp')return Response.json(device);
			if(url==='/api/desktop/integrations/credentials/login'){
				if(opts.method!=='PUT')return Response.json(login);
				const body=JSON.parse(opts.body);
				test.writes.push(body);
				if(test.fail)return Response.json({error:'failed'},{status:500});
				test.stored=body.password;
				login.updated_at='v2';
				return Response.json({status:'ok'});
			}
			if(url==='/api/desktop/rdp/ticket?device_id=rdp')return Response.json({ticket:'fixture',username:'alice',domain:'LAB',has_password:true,password:test.stored});
			return original(url,opts);
		};
		QuickConnectRDP.preload=async()=>{};
		QuickConnectRDP.connect=(_,opts)=>{test.attempts.push(opts);return {shutdown(){},focus(){},setVisible(){}};};
		test.attempt=()=>test.attempts.at(-1);
		test.reconnect=async()=>{
			const n=test.attempts.length;
			qc.q('[data-qc-disconnect]').click();
			qc.q('.vd-qc-rdp-container [data-action="reconnect"]').click();
			await qc.wait(()=>test.attempts.length>n,'reconnect');
		};
		test.reject=async()=>{
			test.attempt().onError('desktop.qc_rdp_error_logon_failure');
			qc.q('[data-action="use-other-password"]').click();
			await qc.wait(()=>qc.q('.vd-qc-login'),'password dialog');
		};
		test.submit=async(value,remember)=>{
			const n=test.attempts.length;
			qc.q('.vd-qc-login input[type=password]').value=value;
			if(remember)qc.q('.vd-qc-login input[type=checkbox]').click();
			qc.q('.vd-qc-login [data-action="ok"]').click();
			await qc.wait(()=>test.attempts.length>n,'next login');
		};
		auditTest.openApp('quick-connect');
		await qc.wait(()=>qc.row('rdp'),'RDP device');
		qc.row('rdp').click();
		await qc.wait(()=>test.attempt(),'first login');
		await test.reject();
	}`)
	qcSessionShot(t, page, "rdp-password-update")
	result := qcEval(page, `async()=>{
		const f=rdpFixture,out={},typed=' fixture-ä<&> ';
		const form=qc.q('.vd-qc-login'),check=form.querySelector('input[type=checkbox]');
		const content=form.querySelector('.vd-qc-login-body');
		const reachable=node=>{
			const r=node.getBoundingClientRect();
			return r.width>0 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight &&
				node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
		};
		out.visible=!check.checked && reachable(check) && reachable(form.querySelector('button[type=submit]')) &&
			content.scrollWidth<=content.clientWidth && content.textContent.includes(t('desktop.qc_rdp_update_scope'));
		await f.submit(typed,false);
		f.attempt().onStatus('connected');
		await qc.sleep(30);
		out.once=f.attempt().password===typed && f.writes.length===0;
		await f.reconnect();
		out.original=f.attempt().password===f.stored && f.stored!==typed;
		await f.reject();
		await f.submit(typed,true);
		out.waits=f.writes.length===0 && f.attempt().password===typed;
		f.attempt().onStatus('connected');
		await qc.wait(()=>qc.q('.vd-qc-notify')?.textContent===t('desktop.qc_password_stored'),'saved');
		const body=f.writes[0];
		out.saved=f.writes.length===1 && f.stored===typed && body.username===f.login.username &&
			body.host===f.login.host && body.description===f.login.description && body.certificate_mode==='upload' &&
			!('allow_python' in body) && !('allow_virtual_computers' in body);
		await qc.wait(()=>qc.row('rdp'),'device reload');
		await f.reconnect();
		out.updated=f.attempt().password===typed && !qc.q('.vd-qc-login');
		await f.reject();
		await f.submit('fixture-next',true);
		f.fail=true;
		f.attempt().onStatus('connected');
		await qc.wait(()=>qc.q('.vd-qc-notify')?.textContent===t('desktop.qc_rdp_update_failed'),'save failure');
		out.failure=f.writes.length===2 && f.stored===typed && qc.q('[data-qc-statusbar]').dataset.state==='connected';
		qc.q('.vd-qc-notify').click();
		f.fail=false;
		await f.reconnect();
		await f.reject();
		await f.submit('stale-fixture',true);
		f.login.updated_at='edited-elsewhere';
		f.attempt().onStatus('connected');
		await qc.wait(()=>qc.q('.vd-qc-notify')?.textContent===t('desktop.qc_rdp_update_failed'),'stale login');
		out.stale=f.writes.length===2 && f.stored===typed;
		out.errors=fixtureErrors.length===0;
		return out;
	}`)
	qcExpect(t, result, "visible", "once", "original", "waits", "saved", "updated", "failure", "stale", "errors")
}

// The real wasm client signs in through the real RDCleanPath gateway against a
// fake server that runs CredSSP up to the NTLM AUTHENTICATE message.
func TestDesktopQuickConnectRDPSignInBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowserWith(t, nil)

	cases := []struct{ name, username, domain, password string }{
		{"domain account", "alice", "CORP", "artificial-Pässword-1"},
		{"local account", "bob", "", "artificial-password-2"},
	}
	passwords := make(chan string, len(cases))
	results := make(chan rdpSignIn, len(cases))
	port := startFakeCredSSPServer(t, passwords, results)

	db, err := inventory.InitDB(filepath.Join(t.TempDir(), "inventory.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := inventory.AddDevice(db, inventory.DeviceRecord{ID: "rdp1", Name: "rdp1", Type: "server", Protocol: "rdp", IPAddress: "127.0.0.1", Port: port, Tags: []string{}}); err != nil {
		t.Fatal(err)
	}
	store := desktop.NewRDPTicketStore()
	script := readDesktopAssetText(t, "js/desktop/apps/quickconnect-rdp.js")
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprintf(w, "<!doctype html><body><div id=\"screen\" style=\"width:800px;height:600px\"></div><script>(()=>{\n%s\n})();</script>", script)
	})
	mux.Handle("/api/desktop/rdp", desktop.HandleRDPProxy(db, slog.New(slog.NewTextHandler(io.Discard, nil)), store))
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			ticket, err := store.Issue("rdp1")
			if err != nil {
				t.Fatal(err)
			}
			page := browser.MustPage().Timeout(60 * time.Second)
			defer func() { _ = page.Close() }()
			page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
			passwords <- c.password
			page.MustEval(`(port,ticket,username,domain,password)=>{
				window.rdpError='';
				window.rdpSession=QuickConnectRDP.connect(document.getElementById('screen'),{deviceId:'rdp1',host:'127.0.0.1',port,ticket,username,domain,password,
					onError:(key,detail)=>{window.rdpError=key+': '+detail;}});
			}`, port, ticket, c.username, c.domain, c.password)

			var got rdpSignIn
			select {
			case got = <-results:
			case <-time.After(20 * time.Second):
				t.Fatalf("no NTLM AUTHENTICATE message; client reported %q", page.MustEval(`()=>window.rdpError`).Str())
			}
			if got.err != nil {
				time.Sleep(time.Second)
				t.Fatalf("fake server: %v; client reported %q", got.err, page.MustEval(`()=>window.rdpError`).Str())
			}
			t.Logf("signed in: user=%q domain=%q proofOK=%v", got.user, got.domain, got.proofOK)
			if got.user != c.username || got.domain != c.domain || !got.proofOK {
				t.Fatalf("got user %q domain %q proof %v, want user %q domain %q and a valid proof", got.user, got.domain, got.proofOK, c.username, c.domain)
			}
		})
	}
}

// startFakeCredSSPServer serves connections one after another. Each one takes
// the expected password from passwords and reports on results.
func startFakeCredSSPServer(t *testing.T, passwords <-chan string, results chan<- rdpSignIn) int {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	tmpl := &x509.Certificate{SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "fake-rdp"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour)}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	config := &tls.Config{Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: key}}}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			_ = conn.SetDeadline(time.Now().Add(15 * time.Second))
			// A connection that ends before X.224 is not a sign-in attempt.
			var header [4]byte
			if _, err := io.ReadFull(conn, header[:]); err == nil {
				got := serveCredSSP(conn, int(binary.BigEndian.Uint16(header[2:])), config, <-passwords)
				results <- got
			}
			_ = conn.Close()
		}
	}()
	return listener.Addr().(*net.TCPAddr).Port
}

func serveCredSSP(conn net.Conn, tpktLen int, config *tls.Config, password string) (got rdpSignIn) {
	if _, err := io.CopyN(io.Discard, conn, int64(tpktLen-4)); err != nil {
		return rdpSignIn{err: fmt.Errorf("read X.224 request: %w", err)}
	}
	// X.224 connection confirm selecting PROTOCOL_HYBRID.
	if _, err := conn.Write([]byte{0x03, 0x00, 0x00, 0x13, 0x0e, 0xd0, 0x00, 0x00, 0x12, 0x34, 0x00, 0x02, 0x1f, 0x08, 0x00, 0x02, 0x00, 0x00, 0x00}); err != nil {
		return rdpSignIn{err: fmt.Errorf("write X.224 confirm: %w", err)}
	}
	secure := tls.Server(conn, config)

	if _, err := readNTLMMessage(secure, 1); err != nil {
		return rdpSignIn{err: fmt.Errorf("read NEGOTIATE: %w", err)}
	}
	serverChallenge := []byte{1, 2, 3, 4, 5, 6, 7, 8}
	reply := derTLV(0x30,
		derTLV(0xa0, []byte{0x02, 0x01, 0x06}),
		derTLV(0xa1, derTLV(0x30, derTLV(0x30, derTLV(0xa0, derTLV(0x04, ntlmChallenge(serverChallenge)))))))
	if _, err := secure.Write(reply); err != nil {
		return rdpSignIn{err: fmt.Errorf("write CHALLENGE: %w", err)}
	}

	message, err := readNTLMMessage(secure, 3)
	if err != nil {
		return rdpSignIn{err: fmt.Errorf("read AUTHENTICATE: %w", err)}
	}
	field := func(header int) []byte {
		if len(message) < header+8 {
			return nil
		}
		length := int(binary.LittleEndian.Uint16(message[header:]))
		offset := int(binary.LittleEndian.Uint32(message[header+4:]))
		if offset < 0 || offset > len(message) || length > len(message)-offset {
			return nil
		}
		return message[offset : offset+length]
	}
	got.domain, got.user = fromUTF16LE(field(28)), fromUTF16LE(field(36))
	if nt := field(20); len(nt) > 16 {
		// NTLMv2: the key is derived from password, user and domain.
		hash := md4.New()
		hash.Write(toUTF16LE(password))
		owf := hmacMD5(hash.Sum(nil), toUTF16LE(strings.ToUpper(got.user)+got.domain))
		got.proofOK = hmac.Equal(hmacMD5(owf, append(append([]byte(nil), serverChallenge...), nt[16:]...)), nt[:16])
	}
	// End the fixture at authentication with STATUS_LOGON_FAILURE so the real
	// client can exercise the recovery actions without opening a desktop.
	_, got.err = secure.Write(derTLV(0x30, derTLV(0xa0, []byte{2, 1, 6}),
		derTLV(0xa4, []byte{2, 4, 0xc0, 0, 0, 0x6d})))
	return got
}

// readNTLMMessage reads one TSRequest and returns it from its NTLM message on,
// which must be of the given type.
func readNTLMMessage(r io.Reader, messageType byte) ([]byte, error) {
	head := make([]byte, 2)
	if _, err := io.ReadFull(r, head); err != nil {
		return nil, err
	}
	length := int(head[1])
	if head[1] >= 0x80 {
		extra := make([]byte, int(head[1]&0x7f))
		if len(extra) > 2 {
			return nil, fmt.Errorf("TSRequest too long")
		}
		if _, err := io.ReadFull(r, extra); err != nil {
			return nil, err
		}
		head, length = append(head, extra...), 0
		for _, b := range extra {
			length = length<<8 | int(b)
		}
	}
	body := make([]byte, length)
	if _, err := io.ReadFull(r, body); err != nil {
		return nil, err
	}
	request := append(head, body...)
	at := bytes.Index(request, []byte("NTLMSSP\x00"))
	if at < 0 || len(request) < at+12 || request[at+8] != messageType {
		return nil, fmt.Errorf("no NTLM message of type %d in % x", messageType, request[:min(len(request), 64)])
	}
	return request[at:], nil
}

func ntlmChallenge(serverChallenge []byte) []byte {
	name := toUTF16LE("FAKERDP")
	pair := func(id uint16, value []byte) []byte {
		out := binary.LittleEndian.AppendUint16(nil, id)
		out = binary.LittleEndian.AppendUint16(out, uint16(len(value)))
		return append(out, value...)
	}
	// Windows FILETIME: 100 ns ticks since 1601.
	stamp := binary.LittleEndian.AppendUint64(nil, uint64(time.Now().Unix()+11644473600)*10_000_000)
	// NbDomainName, NbComputerName, Timestamp, EOL.
	info := bytes.Join([][]byte{pair(2, name), pair(1, name), pair(7, stamp), pair(0, nil)}, nil)
	const headerLen = 56
	span := func(out []byte, length, offset int) []byte {
		out = binary.LittleEndian.AppendUint16(out, uint16(length))
		out = binary.LittleEndian.AppendUint16(out, uint16(length))
		return binary.LittleEndian.AppendUint32(out, uint32(offset))
	}
	out := append([]byte("NTLMSSP\x00"), 2, 0, 0, 0)
	out = span(out, len(name), headerLen)
	// Unicode, target, sign, seal, NTLM, always sign, server target, extended
	// session security, target info, version, 128/56 bit, key exchange.
	out = binary.LittleEndian.AppendUint32(out, 0xe28a8235)
	out = append(out, serverChallenge...)
	out = append(out, make([]byte, 8)...)
	out = span(out, len(info), headerLen+len(name))
	out = append(out, 10, 0, 0x61, 0x4a, 0, 0, 0, 15)
	return append(append(out, name...), info...)
}

func derTLV(tag byte, parts ...[]byte) []byte {
	body := bytes.Join(parts, nil)
	switch n := len(body); {
	case n < 0x80:
		return append([]byte{tag, byte(n)}, body...)
	case n < 0x100:
		return append([]byte{tag, 0x81, byte(n)}, body...)
	default:
		return append([]byte{tag, 0x82, byte(n >> 8), byte(n)}, body...)
	}
}

func hmacMD5(key, data []byte) []byte {
	mac := hmac.New(md5.New, key)
	mac.Write(data)
	return mac.Sum(nil)
}

func toUTF16LE(s string) []byte {
	var out []byte
	for _, unit := range utf16.Encode([]rune(s)) {
		out = binary.LittleEndian.AppendUint16(out, unit)
	}
	return out
}

func fromUTF16LE(b []byte) string {
	units := make([]uint16, len(b)/2)
	for i := range units {
		units[i] = binary.LittleEndian.Uint16(b[2*i:])
	}
	return string(utf16.Decode(units))
}
