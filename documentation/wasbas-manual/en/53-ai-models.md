---
id: ai-models
title: AI models
summary: Generate text from a GGUF model or use the three smaller on-device models for understanding commands, extracting records, comparing text, transcribing speech and describing pictures, and learn their limits, their download rules and how exported apps carry them.
---

A WasBas program can use small AI models. The models run on the device of the player, or in the engine of the AuraGo server for an agent run. They understand a command and choose a tool, fill a record from a sentence, turn text into vectors for comparison, turn speech into words and describe a picture.

This chapter explains how the models load, how jobs work, how to use [[Understand]] with a small set of tools, and where the limits are. It also covers the exported apps. The calls are described in the reference entries, which this chapter does not repeat. Chapter [[microphone-camera]] explains the microphone and the camera that feed [[Transcribe]] and [[Describe]]. Chapter [[host-ai]] shows how a backend uses AI calls for its web pages.

## Generating text with a local GGUF model

Use [[LlmLoad]] for free-form text generation. Choose a GGUF file on your device or approve a direct Hugging Face download of LiquidAI LFM3 1.7B Q4_K_M (1.10 GB). The download includes only the model. The player runs inference in a local WebAssembly worker and tries WebGPU first. [[LlmBackend]] reports the active path. HTTPS or localhost gives the browser the best chance to use WebGPU.

```basic
If LlmLoad() Then
    Print LlmBackend()
    Print LlmGenerate("Give a research vessel a memorable name.", 36, 0.6)
    If LlmError() <> "" Then Print LlmError()
    LlmUnload
Else
    Print LlmError()
End If
```

`LlmLoad()` without an argument offers both sources. An approved download is saved in the browser, and later loads and other programs use it with no question and no network. The first load after opening the page checks the file, which can take about 20 seconds on a desktop PC. A program that should use another GGUF passes `"local"`. With `"hf"` the question offers just the pinned download, and only when no usable saved copy exists. With `"local"` only the file picker opens. Select a trusted single-file GGUF up to 2 GiB with a supported architecture and chat template. Model weights, context and runtime buffers all need space on your device. The tested model uses a context of 2048 tokens shared between the formatted prompt and the answer.

For an animated app, call [[LlmStartLoad]] once and use [[LlmProgress]] and [[LlmBusy]] in the drawing loop. Once [[LlmReady]] is true, call [[LlmStart]] and redraw [[LlmText]] on each frame. One session handles one request at a time. [[LlmCancel]] stops work. [[LlmUnload]] releases the model. Program exit also releases it.

Try **First Light** to carry the previous answer into a conversation, **Nightwire** to interview witnesses, and **Wildtype** to turn a JSON object into a flower. Ask for the fields you need in the instruction and pass True as the last argument to [[LlmGenerate]] or [[LlmStart]]. Check the returned text and each value before using it. A token limit can truncate a reply.

GGUF sessions run in the browser, including standalone HTML players. Exports carry the runtime and ask the player to choose the weights at run time. Local files and prompts stay on the device. BASIC cannot supply a URL or a file path to these commands. Headless runs return `no engine` without opening a picker or contacting a server. The smaller models below use a separate job queue.

## Models and loading

There are three task models. Each one is a pinned file, and the program needs only the models that its calls use:

| Model | Used by | Size |
| --- | --- | --- |
| needle3 | [[Understand]], [[Extract]], [[Embed]] and their `Start` forms | 35,335,380 bytes |
| whistle | [[Transcribe]] and [[StartTranscribe]] | 16,919,407 bytes |
| mirage | [[Describe]] and [[StartDescribe]] | 21,611,043 bytes |

The models run in an engine. Each download is checked against its size and its SHA-256 checksum before use. A model that does not match its checksum is not used.

A program can ask whether the models are ready:

- [[AiWait]] waits until the models are ready or one of them is not available. It returns True when they are ready.
- [[AiReady]] gives True when the models are ready now, without waiting.
- [[AiProgress]] gives the loading progress from 0 to 1. It is 1 when the program needs no model or when the models are ready, and below 1 otherwise. In a browser the value in between follows the download and stays below 1 until the models are ready. In the Go interpreter it is 0 while a model is missing, because that interpreter never downloads. The number in a browser program can lag a little behind the download display of the page.

The model line next to the run status shows the state of the models. "Loading AI models … {percent} %" appears while a model loads. "AI ready" appears when the models are ready, and "AI working" appears while a job runs. A model that cannot be used gets the line "AI model {name} is not available." On a desktop or Android app the model line sits inside the status line at the bottom of the window, because such an app has no top bar.

Without a model, every AI call raises runtime error 92, and the jobs of the program end as unavailable. The next example shows that behaviour, and it runs without any model:

```basic title="A program without a model"
' AI without a provider: readiness is False, every job is unavailable (92) and the text checks still raise 5.
' Opens a door.
Tool Sub Open(target As String)
    Print "open " & target
End Sub
Print AiWait() & " " & AiReady() & " " & AiProgress()
Try
    Dim v() As Single = Embed("x")
    Print "no error"
Catch e As RuntimeError
    Print "embed " & e.Number & " " & AiReason()
End Try
Dim j As Job(Of Single()) = StartEmbed("x")
Print j.Done & " " & j.Success
Try
    Dim w() As Single = j.Result
    Print "no error"
Catch e As RuntimeError
    Print "result " & e.Number & " " & AiReason()
End Try
Try
    Dim u() As Single = Embed("")
    Print "no error"
Catch e As RuntimeError
    Print "empty " & e.Number
End Try
Try
    Dim r As Understanding = Understand("open the door", Open)
    Print "no error"
Catch e As RuntimeError
    Print "understand " & e.Number & " " & AiReason()
End Try
```
```output
False False 0
embed 92 missing
True False
result 92 missing
empty 5
understand 92 missing
```

[[AiReason]] gives the reason for the last failure. Chapter [[runtime-errors]] lists the reasons for error 92 and error 93. The text check is different: an empty text raises error 5 before any model is needed.

### Questions and the model line

In the IDE, the AuraGo server keeps the model files. When a program needs a model that the server does not hold yet, the player is asked first. The question reads "Download {name} ({size}) from huggingface.co?" and has two buttons, **Download** and **Not now**. **Not now** is the focused button, so Enter declines, and Escape also means **Not now**.

- A model that the player declines stays off for the current run. The next run asks again.
- An accepted question covers one attempt. A download that fails does not count as accepted, so the next run asks again.
- After a finished download, the question does not come back.

The model line names every model that is not available and gives the reason. A later question does not remove the names already on the line: a model that failed, was declined or was offline earlier in the run stays named until the run ends. A model that the player declined reads "AI model {name} is off for this run." When the server does not allow downloads and the model is missing, the line reads "No network: place {name}.cact in the data directory under wasbas-models."

## Jobs

Calls that take a long time have a `Start` form. [[StartEmbed]], [[StartExtract]], [[StartUnderstand]], [[StartTranscribe]] and [[StartDescribe]] start the work in the background and return a [[Job]] of the result type. The statement does not wait.

A [[Job]] has four members:

- `Done` is True when the job has finished, failed or been cancelled. Reading it never raises an error.
- `Wait` waits until the job has finished. It never raises an error.
- `Success` is True when the job produced a result. It never raises an error.
- `Result` gives the answer. It waits until the job has finished. It raises runtime error 92 when the model is not available, 93 when the job failed, and 94 after [[Job.Cancel]].

A program can hold at most 64 jobs at the same time. A job takes its place when it starts, and it gives the place back when the program reads its `Result` or its `Success`. A job that has finished but that nobody has read still holds its place, and `Done`, `Wait` and `Cancel` do not give it back. Starting a 65th job raises runtime error 7. The synchronous calls such as [[Embed]] read their own result, so they never hold a place.

```basic no-run title="Wait for an embedding"
Dim j As Job(Of Single()) = StartEmbed("bread with rye flour")
j.Wait()
If j.Success Then
    Dim v() As Single = j.Result
    Print UBound(v) + 1
End If
```

## Tool Sub and triggers

[[Understand]] reads a sentence and chooses calls to the tools that you name. Without tool names it offers every tool of the program. A tool is a [[Sub]] that is marked with the word `Tool`. The comment lines above a `Tool Sub` describe the tool to the model, and a comment line such as `' room: the room, such as kitchen or hall` describes the parameter `room`. A number parameter can have a range, written as `' warp [0 To 9]: the warp factor`, and a parameter can also be an [[Enum]].

```basic no-run title="A tool and a command"
' Turns the light of a room on or off.
' room: the room, such as kitchen or hall
' lit: True for on, False for off
Tool Sub Light(room As String, lit As Boolean)
    Print room & " " & lit
End Sub
Dim u As Understanding = Understand("turn on the kitchen light", Light)
```

[[Understand]] returns an [[Understanding]]. Each call that the model chose and that passed its checks is run, in the order of the answer, and appears in `Calls` as a [[ToolCall]] with the name of the tool and its arguments. `Rejected` counts the calls that were refused or withheld and therefore not run. A call that the model gives after the eighth one is also counted as rejected, because one answer runs at most 8 calls.

Trigger words are words that you attach to a tool with [[When]], so that the model chooses that tool when the player uses them. The reference measures the effect of trigger words, and the next section shows the figures.

## Few tools per scene

Give [[Understand]] only the tools that fit the current scene, by naming them: `Understand(text, Light, Open)`. A set of three to five tools gives the most reliable choices. A large set mixes up tools that sound alike.

The reference for [[Understand]] measures the effect of the wording. In English, a plain sentence matched the right tool 55 percent of the time, and 90 percent with synonyms and trigger words. In German the figures were 25 and 70 percent. Compound commands, such as "open the door and turn on the light", were often missed, so split them into two sentences.

The demo "Command Bridge" (order 54 in the example library) is a starship bridge that you steer by typing or speaking. Four `Tool Sub`s, `Course`, `Speed` (the warp), `Shields` and `Hail`, are the tools that [[StartUnderstand]] chooses from when the exact verb table does not read a line. Every value that the model suggests is checked before the ship moves, and a refusal says why in the log. Try `course 270`, `warp 5`, `shields 80`, `hail the nautilus`, or the German `kurs 270 und warp 3`; English and German both work. Number words work too, also with "and" inside them, as in `course two hundred and seventy`. If the model names a number that is not in the order, or picks a tool that contradicts the order's own word, its answer is refused and the verb table reads the order. In the measurement, 16 of 16 typed orders were fully right, against 13 of 16 spoken orders, in a preliminary study with synthetic voices only. Real voices, noise and accents were not measured. Without a model the demo says that the AI model is not available and the verb table reads every line, and without a microphone it says that the microphone is not available and typing stays.

## Understand with Calls, Rejected and "Confidence is not a filter"

[[Understand]] gives a confidence value through [[AiConfidence]] and a reason through [[AiReason]]. The confidence is for display. The program has no threshold setting, so it is not a filter, and a low value does not mean that the call is wrong. The engine itself holds back calls that it doubts, and they count in `Rejected`.

[[Understand]] runs the chosen tools itself, after it has checked each call against the description of its tool. A program that acts on the calls should therefore:

- Let each `Tool Sub` check that its action fits the state of the program, and let the player confirm an action that has an effect.
- Read `Rejected` and `Calls`, and tell the player when a command was not understood.
- Never use the confidence to decide whether a call is right. Show it if you like.

## Design rules

- Use [[Understand]] for commands with a small set of tools, and keep the tools in one scene.
- Give each tool a short description and clear trigger words.
- Split compound commands, and tell the player what the program did.
- Check [[AiWait]] or [[AiReady]] before the first call, and give the player a plain menu when the model is missing.
- Keep the text of each call short. The text of an AI call may have 1 to 4000 characters.
- Let each tool check its own action, and do not decide on the confidence alone.

## Extract on complete sentences

[[Extract]] fills the fields of a record from a sentence. The record is a user [[Type]] whose fields are [[String]], [[Boolean]], whole numbers, [[Single]], [[Double]] or an [[Enum]]. [[Extract]] returns True when the model gave a record, and it fills only the fields that the text names. It returns False, and leaves the variable unchanged, when no record came back, when a field is not found in the text, or when the request was negated. [[AiReason]] then says why.

Extract works best on complete sentences with literal values. The reference measured 3 of 12 correct answers on fragments, so write the text as a full sentence. The model may normalise a value: "12,50" can come back as 12.5. Accept the normalised value, or read the original line again.

An [[Enum]] field takes a word from the text that matches one of its members. The model does not infer a member that the text does not name.

```basic no-run title="Fill a record from a sentence"
Type Bread
    Name As String
    Weight As Single
    Sourdough As Boolean
End Type
Dim b As Bread
If Extract("The rye loaf weighs 1,2 kilograms and it is sourdough.", b) Then
    Print b.Name & " " & b.Weight & " " & b.Sourdough
End If
```

## Enum word matches

An [[Enum]] field takes a word from the text that matches one of its members. The model does not infer a member that the text does not name, so the sentence must contain a word that matches the member that you expect.

## Embed, Similarity and the Note Galaxy recipe

[[Embed]] turns a text into a vector of 3072 [[Single]] values. The vector is not normalised. The reference measures 13 to 18 milliseconds for each word. [[Similarity]] gives the cosine of two vectors of the same length as a [[Double]]. It needs non-empty arrays of equal length, and otherwise it raises runtime error 5. A zero vector gives 0.

The vectors are meant for ranking a text against a few short English theme descriptions, written like tool descriptions. They are weak for German texts and for comparing two arbitrary texts, so compare the order of the scores and never show them as percentages.

```basic no-run title="Rank a note against two themes"
Dim note() As Single = Embed("bread with rye flour")
Dim cooking() As Single = Embed("Notes about cooking: recipes, food, kitchen, baking, ingredients.")
Dim travel() As Single = Embed("Notes about travel: trips, hotels, trains, flights, holidays.")
If Similarity(note, cooking) > Similarity(note, travel) Then Print "cooking" Else Print "travel"
```

The demo "Note Galaxy" (order 51 in the example library) follows this recipe. It starts one [[StartEmbed]] job for each of six anchor texts and each of 48 notes, and it polls [[Job.Done]] on every frame. It reads the `Result` of each job that has finished, and it places each note by comparing its vector with the anchors. A search that the player types is ranked with [[Similarity]]. Without the model, the demo places the notes by keyword match.

## Transcribe

[[Transcribe]] turns a sound clip into a [[Transcript]] with the whistle model. The clip may be at most 120 seconds long. The language may be an empty text, or one of the codes en, de, fr, es, it, nl or pl. Keywords may be given as a text of at most 4000 units. A bad option raises runtime error 5.

A [[Transcript]] has the members `Text`, `Language` and `Words`. `Words` is a list of [[Word]] values, and it keeps at most 1024 words. Each [[Word]] has `Text`, `Start`, `Finish` and `Probability`. Silence gives an empty transcript, not an error.

```basic no-run title="Transcribe a recording"
Dim clip As Integer = MicRecord(3)
Dim t As Transcript = Transcribe(clip, "en")
Print t.Text
```

A program that defines its own class named `Transcript` keeps its class. Then `Dim t As Transcript = Transcribe(clip)` fails with compile error WB2104, while `Print Transcribe(clip).Text` still compiles, because the result is not stored in a variable of that name. Give your own class another name.

The demo "Subtitle Studio" (order 52 in the example library) uses [[StartTranscribe]] with the speech model to transcribe seven short public-domain readings, in English, German, French, Spanish, Italian, Dutch and Polish. Its Compare panel shows how close the heard words are to the prepared text: the word match, the detected language and up to four differing words. Press `T` to transcribe a clip and `A` to transcribe all of them. `R` records your own voice for 6 seconds with [[MicStart]] and [[MicStop]] and transcribes it afterwards, because speech is not transcribed live. The seven recordings are human readers from the LibriVox project, in the public domain. In the measurement, one test run in Chrome with the real speech model, the language was found for 7 of 7 clips, and the word match was between 71 and 100 percent, depending on the language. Other voices, noise and accents can be misheard more often. Without a model a chip says so and the prepared subtitles go on, and without a microphone `R` says so.

In an agent run, and in `wasbas-dev run --models`, [[Transcribe]] works for a sound file that the program loaded with [[LoadSound]], when the whistle model is in the model store of the server. The file must be a WAV file with PCM or floating-point sound and at most 120 seconds, and the program must be able to find it as an asset. Any other sound handle raises runtime error 5, as does a WAV file that is empty, too long or unreadable. A clip from [[MicRecord]] fails the same way, because there is no microphone and [[MicRecord]] gives the handle 0. Chapter [[microphone-camera]] describes the microphone.

## Describe

[[Describe]] reads a picture with the mirage model and returns a [[Scene]]. The second argument chooses the parts to find, separated by commas: `objects`, `text` and `scene`. Name at least one part, and do not repeat a part. The parts may come in any order and in upper or lower case, so `"text,OBJECTS"` asks for the same parts as `"objects,text"`. A bad list of parts, a handle that is not an image and a language that is not in the list raise runtime error 5. No picture is refused for its size. When the longer side of the picture is more than 512 pixels, the model gets a smaller copy whose longer side is 512 pixels. The results still refer to the original picture.

A [[Scene]] has `Objects`, `Texts`, `Background` and `Style`. Each [[SceneObject]] has a `Name`, a box (`X`, `Y`, `Width` and `Height`), a `Score`, a `Color` and an `Outline` of [[Vec2]] points. Each [[SceneText]] has a `Text`, a box and a `Score`. The boxes and outlines are in pixels of the picture that you gave to [[Describe]]. The model itself answers on a grid from 0 to 1000 for each side, and WasBas converts the grid values to pixels. A scene keeps at most 256 objects and at most 256 texts, and an outline has at most 4096 points.

```basic no-run title="Describe a picture"
Dim img As Integer = CamSnapshot()
Dim s As Scene = Describe(img, "objects,text")
Print s.Background
```

The demo "Lens" (order 53 in the example library) reads eight pictures, two signs and six photographs, with [[StartDescribe]], one job at a time. Printed text on the signs is read reliably and typed into a READ panel letter by letter, while the object names on the photographs are guesses, which is why the panel is headed "what the model thinks". A text item that looks like noise is kept out of the READ text: one with fewer than three letters, or with a digit mixed in with its letters, is shown dimmed instead: under the line "unclear - the model's guess, not read text" when the picture has no clear text, or as a small "unclear:" note beside the typed text, and its box on the picture is a dim outline. This is there because handwriting comes back from the model as noise, and noise must not look like printed words. A score slider only hides entries, and keys `1`, `2` and `3` show the layers for objects, text and scene. In the measurement, both signs were read word for word, about four in ten object names on the six photographs were right, about four in ten were vague and about two in ten were wrong, and handwriting was not read. Press `C` to use the camera, and `SPACE` to take a snapshot and describe it. Without a model a chip says so and the prepared answers stay, and without a camera `C` says so.

## Limits

| Limit | Value | Error |
| --- | --- | --- |
| Jobs held at the same time | 64 | 7 when the 65th job starts |
| Calls run by one [[Understand]] | 8 | the rest are counted as rejected |
| Length of a text argument | 1 to 4000 characters | 5 |
| Sound for [[Transcribe]] | 1 sample to 120 seconds | 5 |
| Words in a [[Transcript]] | 1024 | words beyond 1024 are dropped |
| Objects and texts in a [[Scene]] | 256 each | objects and texts beyond 256 are dropped |
| Points in an outline | 4096 | points beyond 4096 are dropped |
| Time for one model call (agent run and `wasbas-dev run`) | 150 seconds | 93 "time limit" |
| Model time for one run (agent run and `wasbas-dev run`) | 300 seconds | 93 "time limit" |

Inside a [[threads|Thread]], an AI call raises runtime error [[rt73]], "Advanced feature unavailable", in the browser and in the Go interpreter. Every AI call counts, including [[AiReady]] and [[AiWait]]. The microphone and camera calls of chapter [[microphone-camera]] raise the same error in a thread. Make these calls in the main program, and give the thread only the results.

A browser sets no time limit for a model call. The two time limits belong to the Go interpreter, which runs the programs of an agent run and of `wasbas-dev run`. The model time of such a run counts the time of its model calls, and the time limit of the program itself does not count it. A run that has spent its model time gets runtime error 93 with the reason `time limit` from every later model call. A call that runs into the limit of 150 seconds also gets `time limit`. The option `--ai-budget-ms` of `wasbas-dev run` changes the model time of a run, and 0 means the 300 seconds.

In a browser the engine belongs to the page. In an agent run, one engine serves the whole AuraGo server process. A run that wants the engine while another run holds it waits up to 10 seconds, and then every model call of that run gets runtime error 93 with the reason `busy`.

Model calls in an agent run are slower than in a browser. Appendix B lists the reasons that [[AiReason]] gives for errors 92 and 93.

## Privacy

Text, sound and pictures that a model reads stay on the device of the player in a browser. A model file is downloaded only after the player has agreed: in the IDE the AuraGo server downloads it from huggingface.co after the question, and an exported app that downloads its models asks before it does. An app that includes its models, or that gets them from its own server, sends no request to huggingface.co. The consent bar tells the player what stays on the device for the microphone and the camera.

In an agent run, the models run in the engine of the AuraGo server. A run that a remote agent starts over A2A gets no models, and its AI calls raise runtime error 92 with the reason `missing`. The model store of the server holds the files, and the interpreter never downloads them. A model that is not in that store is not used, and a call that needs it raises runtime error 92 with the reason `missing`. The developer tool `wasbas-dev run --models DIR` reads the three files from a folder in the same way and never downloads them. In that tool a running model call cannot be interrupted except by ending the process.

## In exported apps

An export dialog for a program with task model calls lists the models that the program needs under **AI models**. A standalone HTML app and a backend app get two choices:

- **Include in the app (works offline, larger file).** The models are packed into the app. The app works offline, in every browser, and sends no request to another company's server. The app asks no question. The AuraGo server must hold the model files for this, because the export copies them from its model store. When the server does not have a model, the export asks the question "Download {name} ({size}) from huggingface.co?" first. This holds for a backend export too. The text "The AI model {name} is not on this AuraGo server." appears only when the server loses the file after the question and before the export is sent.
- **Download from huggingface.co on first start.** The app is smaller. On first start the app asks first and names the model, its size and the host: "This app uses the AI model {name} ({size}). Download it from huggingface.co? The file is checked before use." A failed connection gives "No connection to huggingface.co: the AI model {name} could not be loaded."

Packing the models is the default. The export dialog says "The export will be about {size}." for the total. For the three task models, a desktop or Android app always includes the models. The dialog shows the download choice disabled. If the player declines a model that the server does not hold, the export stops with a message that says the export needs the AI models on this server, and that a desktop or Android app always carries its models inside. The dialog estimates the size of the app, and it blocks the export when the estimate is above 128 MiB: "With the AI models this app would be about {size}. A desktop or Android app can be at most 128 MiB. Choose another format."

A third case is the install on the AuraGo desktop. An app that is installed there uses the models of this AuraGo server, and the dialog says "The app uses the models of this AuraGo server." The app then loads its models in the same way as in the IDE.

A backend app that includes its models carries them in its package and serves them itself, as described in chapter [[host-release]]. The app asks no question in that case.

Every stored model is checked against its size and its checksum before it is used. A stored file that does not match is deleted and downloaded again. On a page that downloads its models, and on an app with its own server (a backend app), the model line says so when the browser gives the page no storage for models: "This page cannot keep AI models. The next start downloads them again." The next start then asks and downloads again; an app that gets its models from its own server downloads them again without a question. A page that is opened from disk is checked in the same way as any other page, and it keeps its models when the browser gives it storage.

A page on plain HTTP, such as a page on a local network, is not a secure context, so the browser gives it no built-in checksum function. The page then checks the SHA-256 checksum with a routine of its own, which takes a little longer.

## Summary

- Three models serve the calls: needle3 for [[Understand]], [[Extract]] and [[Embed]], whistle for [[Transcribe]], and mirage for [[Describe]].
- Check [[AiWait]] or [[AiReady]] first. Without a model every call raises error 92.
- Use [[Understand]] with three to five tools. Let each tool check its action, and never trust the confidence alone.
- Give [[Extract]] complete sentences, and expect normalised values.
- A player who declines a model is asked again in the next run.
- Exports bundle the GGUF engine. The player supplies the weights locally or approves a checked download. The three task models have separate packing options.
