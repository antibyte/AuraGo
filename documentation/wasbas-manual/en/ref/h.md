---
id: reference-h
title: HideEntity to HttpStatus
summary: Hide 3D entities or work with asynchronous HTTP requests.
---

Start with [[HttpGet]] or [[HttpRequest]]. The call immediately returns a handle. While [[NetState]] reports `pending`, use [[Sleep]] or [[Flip]] to let the browser work. Read the status and body before calling [[NetClose]]. The JSON Explorer and XML Navigator demos implement this pattern with a form timer.

## HideEntity {#ref-hideentity}

{{signatures HideEntity}}

Hides an entity and everything below it. A hidden entity is not drawn, and [[CameraPick]] does not hit it.

#### Parameters
- *entity* — the handle of an entity.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- [[ShowEntity]] shows the entity again. The handle stays valid all the time.
- Hiding stops only the drawing. A body still moves and collides, a sound from [[EmitSound]] still plays, and the
  transform builtins still work.
- A hidden light gives no light, and the particles of a hidden emitter are not drawn.
- The children of a hidden entity stay hidden, even when [[ShowEntity]] shows one of them.
- The interpreter and the Node model mode record the visibility only.

#### Example
```basic
' A door that hides and comes back
Dim door As Integer = CreateCube()
HideEntity door
ShowEntity door
Print "door " & door & " is back"
```
```output
door 1 is back
```

```basic runtime-error=5
' A freed entity cannot be hidden
Dim door As Integer = CreateCube()
FreeEntity door
HideEntity door
```

#### See also
[[ShowEntity]] · [[EntityAlpha]] · [[FreeEntity]] · [[3d-scenes]]

## HostCan {#ref-hostcan}

{{signatures HostCan}}

Checks availability for the current run.

#### Parameters
- *capability* — text.

#### Remarks
This is a synchronous host operation.

#### Example
```basic
Print HostCan("files.read")
```

#### See also
[[host-data]] · [[host-actions]]

## HostClose {#ref-hostclose}

{{signatures HostClose}}

Cancels a pending job or releases its result.

#### Parameters
- *handle* — job number.

#### Remarks
This is a synchronous host operation.

#### Example
```basic
HostClose 0
```

#### See also
[[host-data]] · [[host-actions]]

## HostError {#ref-hosterror}

{{signatures HostError}}

Reads the error code of a failed job.

#### Parameters
- *handle* — job number.

#### Remarks
This is a synchronous host operation.

#### Example
```basic
Print HostError(0)
```

#### See also
[[host-data]] · [[host-actions]]

## HostMode {#ref-hostmode}

{{signatures HostMode}}

Returns aurago, html, backend or offline.

#### Remarks
This is a synchronous host operation.

#### Example
```basic
Print HostMode()
```

#### See also
[[host-data]] · [[host-actions]]

## HostResult {#ref-hostresult}

{{signatures HostResult}}

Reads the completed result as text.

#### Parameters
- *handle* — job number.

#### Remarks
This is a synchronous host operation.

#### Example
```basic
Print HostResult(0)
```

#### See also
[[host-data]] · [[host-actions]]

## HostState {#ref-hoststate}

{{signatures HostState}}

Reads pending, done, error or closed.

#### Parameters
- *handle* — job number.

#### Remarks
This is a synchronous host operation.

#### Example
```basic
Print HostState(0)
```

#### See also
[[host-data]] · [[host-actions]]

## HostVersion {#ref-hostversion}

{{signatures HostVersion}}

Returns the host protocol version.

#### Remarks
This is a synchronous host operation.

#### Example
```basic
Print HostVersion()
```

#### See also
[[host-data]] · [[host-actions]]

## HttpBody {#ref-httpbody}

{{signatures HttpBody}}

Reads the response body as UTF-8 text, including HTTP error responses.

#### Parameters
- *handle* — the integer returned when starting the operation.

#### Returns
A String.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
The example output is for the offline interpreter. In the browser yield with [[Sleep]] or [[Flip]] and check [[NetState]] before reading results.

#### Example
```basic
Print "[" & HttpBody(0) & "]"
```
```output
[]
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetError]] · [[NetClose]] · [[SocketOpen]]

## HttpGet {#ref-httpget}

{{signatures HttpGet}}

Starts a GET and returns a request handle.

#### Parameters
- *url* — an absolute URL with no embedded credentials.

#### Returns
A positive integer handle or 0 if unavailable.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
The browser requires approval and a server that allows cross-origin reads. GET and POST time out after 15 seconds. The example runs offline.

#### Example
```basic
Print HttpGet("https://example.org/")
```
```output
 0
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetError]] · [[NetClose]] · [[SocketOpen]]

## HttpHeader {#ref-httpheader}

{{signatures HttpHeader}}

Reads a browser-visible response header by name.

#### Parameters
- *handle* — the integer returned when starting the operation.
- *name* — the exact name to look up or set.

#### Returns
A String.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
The example output is for the offline interpreter. In the browser yield with [[Sleep]] or [[Flip]] and check [[NetState]] before reading results.

#### Example
```basic
Print "[" & HttpHeader(0, "content-type") & "]"
```
```output
[]
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetError]] · [[NetClose]] · [[SocketOpen]]

## HttpPost {#ref-httppost}

{{signatures HttpPost}}

Posts UTF-8 text and returns a request handle.

#### Parameters
- *url* — an absolute URL with no embedded credentials.
- *body* — UTF-8 request text, empty for GET and HEAD.

#### Returns
A positive integer handle or 0 if unavailable.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
For JSON, set Content-Type to application/json using [[HttpRequest]]. The example runs offline.

#### Example
```basic
Print HttpPost("https://example.org/", "Hello")
```
```output
 0
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetError]] · [[NetClose]] · [[SocketOpen]]

## HttpRequest {#ref-httprequest}

{{signatures HttpRequest}}

Starts a custom HTTP request with JSON headers and a timeout in milliseconds.

#### Parameters
- *method* — GET, POST, PUT, PATCH, DELETE, HEAD or OPTIONS.
- *url* — an absolute URL with no embedded credentials.
- *headers* — a JSON object of string headers, for example `{"Accept":"application/json"}`.
- *body* — UTF-8 request text, empty for GET and HEAD.
- *timeout* — the time limit in milliseconds from 1 to 120000 after approval.

#### Returns
A positive integer handle or 0 if unavailable.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
Use HTTPS with CORS allowing the opaque origin. The loopback hosts localhost and 127.0.0.1 also accept HTTP. The application host is blocked. No redirects, browser credentials or referrer are sent. Allowed headers include Accept, Accept-Language, Content-Type, If-None-Match, If-Modified-Since, Authorization and custom X- headers except method overrides. Never embed secrets in source or exports. The body and decoded response are bounded to 1 MiB each. The example runs offline.

#### Example
```basic
Print HttpRequest("GET", "https://example.org/", "{}", "", 5000)
```
```output
 0
```

#### See also
[[NetState]] · [[NetError]] · [[NetClose]] · [[SocketOpen]]

## HttpStatus {#ref-httpstatus}

{{signatures HttpStatus}}

Reads the HTTP status code or 0 before completion.

#### Parameters
- *handle* — the integer returned when starting the operation.

#### Returns
An Integer.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
The example output is for the offline interpreter. In the browser yield with [[Sleep]] or [[Flip]] and check [[NetState]] before reading results.

#### Example
```basic
Print HttpStatus(0)
```
```output
 0
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetError]] · [[NetClose]] · [[SocketOpen]]
