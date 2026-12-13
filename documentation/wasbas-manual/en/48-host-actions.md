---
id: host-actions
title: Programming the server
summary: Validate JSON, handle events and keep application logic private.
---

Create a module such as `server/api.bas` in the server panel. Each exported handler takes one String and returns one String containing JSON. Declare its public name, function, source, fields and grants in the backend definition.

```text
{"actions":{"score":{"source":"server/api.bas","function":"AddScore","fields":{"points":"number"},"grants":[]}}}
```

```basic
Function AddScore(payload As String) As String
    Dim points As Integer
    points = Val(JsonGet(payload, "/points"))
    If points < 0 Or points > 100000 Then
        Return "{""error"":""invalid_score""}"
    End If
    Return "{""ok"":true}"
End Function
```

Use the preview to send `{"points":850}` to the action. In client code use [[ServerCall]]. An input must contain exactly the declared fields. Validate ranges, lengths and ownership again inside your function. Shape checks alone cannot prove that a score was earned. Use [[ServerUser]] for identity and [[ServerRole]] for role. The worker runs a bounded intermediate program in a separate process. No shell is available.

## Events

Signed-in clients can POST JSON to `/api/score` with their session cookie, exact Origin and the `X-WasBas-CSRF` token from `/wb/info`. A named room maps to an action. Use [[ChannelOpen]], [[ChannelSend]] with JSON, [[ChannelReceive]] and [[ChannelClose]]. An action with the `channels.broadcast` grant can call [[ChannelBroadcast]]. A WebSocket client can also connect to `/rooms/lobby` on the same origin. Bound your message size and poll at a reasonable interval.

For browser-independent events map a webhook action to a dedicated signing key. POST the exact JSON body to `/hooks/score`. Send Unix seconds in `X-WasBas-Time` and the hexadecimal HMAC-SHA256 of `score.<seconds>.<raw body>` in `X-WasBas-Signature`. Valid signatures expire after five minutes. Repeated deliveries are rejected even after restart. Rotate signing keys privately.

[[ServiceRequest]] uses a fixed HTTPS endpoint. [[ServiceSocketOpen]] uses a fixed WSS endpoint. The operator chooses the URL, method and credential variable. A browser can name a granted service and supply content. Configure narrow, read-only credentials.
