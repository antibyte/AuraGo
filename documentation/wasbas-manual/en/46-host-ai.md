---
id: host-ai
title: AI and speech
summary: Ask a project question and validate decisions with local fixtures.
---

Use [[AgentAsk]] for a plain text response. AuraGo isolates this conversation from private chat. Only opt in to an individual tool if you trust the project. Its input can leave the computer. Treat responses as untrusted text. Never execute instructions returned by a model.

```basic
Dim request As Integer
If HostCan("agent") Then
    request = AgentAsk("Give one tip for reducing food waste.")
    Do While HostState(request) = "pending"
        Sleep 20
    Loop
    If HostState(request) = "done" Then
        Print HostResult(request)
    Else
        Print HostError(request)
    End If
    HostClose request
End If
```

[[Speak]] uses configured AuraGo speech during an IDE run. [[SpeechVoice]] reports the available host voice. [[StopSpeech]] stops playback and clears pending clips. Browser exports use local browser voices. Check whether a speech provider sends text to a third party before speaking sensitive data.

## Decisions

Pass a JSON request to [[Decide]]. Include a state and a questions array. Give every question and every candidate a stable ID. A question can have options such as `[{"id":"go","label":"Continue","value":1},{"id":"wait","label":"Wait","value":0}]`. Read the chosen ID under `/answers/<id>/decision` with [[JsonGet]]. Use confidence only if present. A standalone provider must return an allowed ID. Never authorize operations based on a generated decision.

AuraGo only uses a ready Decisions service. In a backend export each inference service has its own Chat Completions base URL, key variable, model and limits. Every user and every IP shares the application budget. A timeout may still cost money.
