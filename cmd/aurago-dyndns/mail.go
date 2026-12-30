package main

import (
	"context"
	"fmt"
	"io"
	"mime"
	"mime/quotedprintable"
	"net"
	"net/smtp"
	"strings"
	"time"

	"aurago/internal/dyndns"
)

var mailText = map[string][2]string{
	"de": {"Dein Anmeldecode", "Der Code gilt 10 Minuten. Gib ihn nur in der AuraGo-App ein, in der Du ihn angefordert hast. Wenn Du ihn nicht angefordert hast, kannst Du diese Nachricht ignorieren." +
		"\n\n" + "Der DynDNS-Dienst verwendet Deine E-Mail-Adresse für den Codeversand. In Deinem Konto speichern wir nur einen Hashwert der Adresse."},
	"en": {"Your sign-in code", "This code expires in 10 minutes. Enter it only in the AuraGo app where you requested it. If you did not request it, ignore this message." +
		"\n\n" + "The DynDNS service uses your email address to send the code. Your account stores only a hash of the address."},
	"cs": {"Tvůj přihlašovací kód", "Kód platí 10 minut. Zadej ho jen v aplikaci AuraGo, ve které sis ho vyžádal. Pokud jsi o kód nežádal, zprávu ignoruj." +
		"\n\n" + "Služba DynDNS potřebuje vaši e-mailovou adresu k odeslání kódu. Do účtu ukládá pouze hash adresy."},
	"da": {"Din loginkode", "Koden gælder i 10 minutter. Brug den kun i den AuraGo-app, hvor du bad om den. Hvis du ikke har bedt om koden, kan du ignorere denne besked." +
		"\n\n" + "DynDNS-tjenesten bruger din e-mailadresse til at sende koden. Den gemmer kun en hashværdi af adressen på din konto."},
	"el": {"Ο κωδικός σύνδεσής σου", "Ο κωδικός ισχύει για 10 λεπτά. Πληκτρολόγησέ τον μόνο στην εφαρμογή AuraGo από την οποία τον ζήτησες. Αν δεν ζήτησες κωδικό, αγνόησε αυτό το μήνυμα." +
		"\n\n" + "Η υπηρεσία DynDNS χρησιμοποιεί τη διεύθυνση email σου για να στείλει τον κωδικό. Στον λογαριασμό σου αποθηκεύεται μόνο το αποτύπωμα (hash) της διεύθυνσης."},
	"es": {"Tu código de acceso", "El código es válido durante 10 minutos. Introdúcelo solo en la aplicación AuraGo en la que lo solicitaste. Si no lo pediste, ignora el mensaje." +
		"\n\n" + "El servicio DynDNS usa tu dirección de correo para enviar el código. Tu cuenta solo guarda un hash de la dirección."},
	"fr": {"Ton code de connexion", "Ce code est valable 10 minutes. Saisis-le uniquement dans l’application AuraGo où tu l’as demandé. Si tu n’as rien demandé, ignore ce message." +
		"\n\n" + "Le service DynDNS utilise votre adresse e-mail pour envoyer le code. Seule l’empreinte de cette adresse est conservée dans votre compte."},
	"hi": {"तुम्हारा साइन-इन कोड", "यह कोड 10 मिनट तक मान्य है। इसे केवल उसी AuraGo ऐप में डालो जहाँ से तुमने इसे माँगा था। अगर तुमने कोड नहीं माँगा है तो इस संदेश को अनदेखा करो।" +
		"\n\n" + "DynDNS सेवा कोड भेजने के लिए आपके ईमेल पते का उपयोग करती है। आपके खाते में पते का केवल हैश सहेजा जाता है।"},
	"it": {"Il tuo codice di accesso", "Il codice vale 10 minuti. Inseriscilo solo nell’app AuraGo da cui lo hai richiesto. Se non lo hai richiesto, ignora questo messaggio." +
		"\n\n" + "Il servizio DynDNS usa il tuo indirizzo email per inviarti il codice. Nel tuo account viene salvato solo un hash dell’indirizzo."},
	"ja": {"ログインコード", "このコードの有効期限は10分です。コードをリクエストした AuraGo アプリにのみ入力してください。心当たりがない場合は、このメールを無視してください。" +
		"\n\n" + "DynDNS サービスはコードの送信にメールアドレスを使用します。アカウントにはアドレスのハッシュ値だけを保存します。"},
	"nl": {"Je inlogcode", "De code is 10 minuten geldig. Vul hem alleen in de AuraGo-app in waarin je hem hebt aangevraagd. Heb je geen code aangevraagd? Negeer dan dit bericht." +
		"\n\n" + "De DynDNS-dienst gebruikt je e-mailadres om de code te versturen. In je account bewaren we alleen een hash van het adres."},
	"no": {"Innloggingskoden din", "Koden er gyldig i 10 minutter. Skriv den bare inn i AuraGo-appen der du ba om den. Hvis du ikke har bedt om en kode, kan du se bort fra meldingen." +
		"\n\n" + "DynDNS-tjenesten bruker e-postadressen din til å sende koden. Kontoen din lagrer bare en hashverdi av adressen."},
	"pl": {"Twój kod logowania", "Kod jest ważny przez 10 minut. Wpisz go wyłącznie w aplikacji AuraGo, w której o niego poproszono. Jeśli to nie Ty, zignoruj tę wiadomość." +
		"\n\n" + "Usługa DynDNS używa Twojego adresu e-mail do wysłania kodu. Na koncie zapisujemy wyłącznie skrót adresu (hash)."},
	"pt": {"O teu código de acesso", "O código é válido durante 10 minutos. Introduz o código apenas na aplicação AuraGo onde o pediste. Se não o pediste, ignora esta mensagem." +
		"\n\n" + "O serviço DynDNS usa o seu endereço de e-mail para enviar o código. Na sua conta fica guardado apenas o hash do endereço."},
	"sv": {"Din inloggningskod", "Koden gäller i 10 minuter. Ange den bara i den AuraGo-app där du begärde den. Om du inte har begärt någon kod kan du bortse från meddelandet." +
		"\n\n" + "DynDNS-tjänsten använder din e-postadress för att skicka koden. I ditt konto sparas bara ett hashvärde av adressen."},
	"zh": {"你的登录验证码", "验证码在 10 分钟内有效。请仅在申请验证码的 AuraGo 应用中输入。如果不是你本人申请，请忽略此邮件。" +
		"\n\n" + "DynDNS 服务使用你的邮箱地址发送验证码。账户中仅保存该地址的哈希值。"},
}

func sendCode(ctx context.Context, to, pin, lang string) error {
	const from = "code@" + dyndns.Zone
	t, ok := mailText[lang]
	if !ok {
		t = mailText["en"]
	}
	var body strings.Builder
	enc := quotedprintable.NewWriter(&body)
	if _, err := fmt.Fprintf(enc, "%s\n\n%s\n\n%s\n\nAuraGo DynDNS\n", t[0], pin, t[1]); err != nil {
		return err
	}
	if err := enc.Close(); err != nil {
		return err
	}
	message := fmt.Sprintf("From: AuraGo DynDNS <%s>\r\nTo: %s\r\nDate: %s\r\nMessage-ID: <%s@%s>\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\nAuto-Submitted: auto-generated\r\n\r\n%s", from, to, time.Now().UTC().Format(time.RFC1123Z), token(), dyndns.Zone, mime.BEncoding.Encode("UTF-8", "AuraGo DynDNS · "+t[0]), body.String())
	conn, err := (&net.Dialer{Timeout: 2 * time.Second}).DialContext(ctx, "tcp4", "127.0.0.1:25")
	if err != nil {
		return err
	}
	defer conn.Close()
	if err := conn.SetDeadline(time.Now().Add(6 * time.Second)); err != nil {
		return err
	}
	c, err := smtp.NewClient(conn, "localhost")
	if err != nil {
		return err
	}
	if err = c.Hello("mail." + dyndns.Zone); err != nil {
		return err
	}
	if err = c.Mail(from); err != nil {
		return err
	}
	if err = c.Rcpt(to); err != nil {
		return err
	}
	w, err := c.Data()
	if err != nil {
		return err
	}
	if _, err = io.WriteString(w, message); err != nil {
		return err
	}
	if err = w.Close(); err != nil {
		return err
	}
	// Acceptance of DATA is final even if QUIT fails.
	_ = c.Quit()
	return nil
}
