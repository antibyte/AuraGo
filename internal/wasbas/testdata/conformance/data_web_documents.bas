' Pure document operations and deterministic offline handles.
Dim doc As String
doc = "{""e/f"":[null,{""~"":""ok""}]}"
Print JsonGet(doc, "/e~1f/1/~0")
Print JsonType(doc, "/e~1f/0")
Print JsonHas(doc, "/e~1f/0")
Print JsonHas(doc, "/e~1f/01")
Print JsonSet(doc, "/e~1f/-", JsonQuote("a""b"))
Print JsonRemove(doc, "/e~1f/0")
Print JsonSet("{}", "/__proto__", "1")
Print JsonHas("{}", "/__proto__")
Print JsonKey("{""z"":2,""a"":1}", "", 0)
Print JsonValid("[0,]")
Print JsonError("true false")
Print JsonCompact(JsonPretty(" [ 1 , 2 ] "))
Print JsonCount(doc, "/e~1f")
Print JsonValue(doc, "/e~1f/1/~0")
Print "[" & JsonSet(doc, "/missing/child", "1") & "]"
doc = "<?xml version='1.0'?><r k='&quot;'><a/>x<a>Y<![CDATA[<&]]>&#x21;</a></r>"
Print XmlText(doc, "/r/a[2]")
Print XmlAttr(doc, "/", "k")
Print XmlCount(doc, "/")
Print XmlGet(doc, "/r/a")
Print XmlName(XmlChild(doc, "/", 1), "/")
Print XmlSetAttr("<r/>", "/", "k", "A&B")
Print XmlSetText("<r><a/></r>", "/r", "x<y")
Print XmlEscape("&<>")
Print XmlValid("<r><x></r>")
Print XmlValid("<!DOCTYPE a><a/>")
Print XmlValid("<a x='1' x='2'/>")
Print XmlValid("<a>&unknown;</a>")
Print XmlError("<a/><b/>")
Print UrlEncode("A+B/c ä")
Print UrlDecode("a%2Bb%20c")
Print "[" & UrlDecode("%zz") & "]"
Dim req As Integer
req = HttpRequest("POST", "https://example.org", "{}", "hello", 100)
Print NetState(req)
Print NetError(req)
Print HttpStatus(req)
Print "[" & HttpBody(req) & HttpHeader(req, "date") & "]"
NetClose req
Print HttpGet("https://example.org")
Print HttpPost("https://example.org", "test")
req = SocketOpen("wss://example.org")
Print SocketSend(req, "ping")
Print SocketAvailable(req)
Print "[" & SocketReceive(req) & "]"
NetClose req
