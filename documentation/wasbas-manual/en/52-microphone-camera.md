---
id: microphone-camera
title: Microphone and camera
summary: Ask the player for the microphone or the camera, record sound clips and utterances, read samples and live pictures, work with pixels and polygons, and handle a program whose device is missing or refused.
---

A program can hear and see. It asks the player first, it records a short clip or a stream of phrases, and it reads the camera as a picture that updates on every frame. The sound and the pictures stay on the device of the player, and the program can go on when a device is missing.

This chapter covers the microphone and camera statements, the pixel and polygon procedures that work on the pictures they produce, and what a program sees when the player says no. Chapter [[sound]] explains sound clips in general, and chapter [[camera]] introduces the camera with a first example. Chapter [[ai-models]] shows how to turn a recording into words with [[Transcribe]] and how to describe a picture with [[Describe]].

## Consent

A program never gets the microphone or the camera without asking. When it calls [[MicRequest]] or [[CamRequest]], a consent bar appears above the program:

- For the microphone the bar says "This program asks for the microphone. Sound stays on this device." with the buttons **Allow** and **Deny**.
- For the camera the bar says "This program asks for the camera. Pictures stay on this device." with the same buttons.
- A program that can also send data out of the page, for example through network functions or functions that talk to the AuraGo server, adds the line "This program can also send data over the network." A program that only uses the on-device AI models does not get the line.

**Deny** is the focused button, so Enter denies. Escape also means Deny. When the player denies a device, the request answers False and later requests of the same run answer False without a new bar. The next run asks again.

The toolbar has a microphone button and a camera button. The microphone button appears for a program that uses the microphone statements of this chapter or reads [[MicLevel]], and the camera button appears for a program that uses the camera statements. A click on a button that is on switches the device off and denies it for the rest of the run. A click on a button that is off turns the device on again, also after a denial. Only the player's own click counts, and a program cannot press the button for the player.

A page that is not a secure context, such as a page served over plain HTTP from another computer, cannot use the devices. The request answers False and no bar appears.

Ask first, and then act on the answer:

```basic no-run title="Ask for the microphone"
If MicRequest() Then
    Print "listening"
Else
    Print "no microphone"
End If
```

## Clips

A clip is a short recording. [[MicRequest]] asks the player and turns the microphone on when the answer is Allow. [[MicOn]] only tells whether the microphone is on, and [[MicOff]] turns it off for the rest of the run. [[MicRecord]] records for the given number of seconds, from 0.1 to 30. It waits for the recording to end and then returns a handle to the clip, which you can play with [[PlaySound]] or pass to [[Transcribe]]. The clip has 16 kHz mono sound.

```basic no-run title="Record two seconds"
If MicRequest() Then
    Dim clip As Integer = MicRecord(2)
    MicOff
    PlaySound clip
End If
```

A time outside the range from 0.1 to 30 seconds raises runtime error 5. With the microphone off, [[MicRecord]] returns 0 at once and records nothing.

[[MicStart]] and [[MicStop]] make a recording of unknown length. [[MicStart]] sets a mark, and [[MicStop]] returns the sound from the mark to now as a clip. It keeps at most the last 30 seconds. Without a mark, [[MicStop]] returns 0.

## Utterances

While the microphone is on, it keeps a ring of the last 30 seconds of sound and listens for phrases. No other statement is needed to start the listening. [[MicUtterance]] gives the next finished phrase as a clip. A phrase starts when speech is heard and ends after about 0.6 seconds of quiet, and a phrase that runs longer than 15 seconds is cut into several clips. Up to four finished phrases wait for the program. A fifth phrase drops the oldest one. The finder measures the quiet level of the room as it listens: when the room gets quieter, it follows at once, and when the room gets louder, it follows slowly. Steady noise such as a fan is tolerated. Music or other people talking in the room can keep a phrase open until it is cut at 15 seconds, a sudden new noise can come out as one false phrase, and a word spoken at the very moment the microphone turns on can be lost.

[[MicUtterance]] never waits. When no phrase is ready, it gives 0, so a loop can check it on every pass.

```basic no-run title="Take the phrases as they finish"
If MicRequest() Then
    Dim clip As Integer
    Do
        clip = MicUtterance()
        If clip <> 0 Then
            Print Transcribe(clip).Text
        End If
        Sleep 100
    Loop Until InKey() = "q"
    MicOff
End If
```

Chapter [[ai-models]] explains [[Transcribe]]. Its results need a model, so check [[AiReady]] first.

Two demos in the example library use the microphone with the speech model. "Subtitle Studio" (order 52) records a short voice clip with [[MicStart]] and [[MicStop]] and transcribes it. "Command Bridge" (order 54) takes spoken orders with [[MicRequest]] and [[MicUtterance]], and it shows each heard line as text in its log. Both explain in chapter [[ai-models]] what they show and what they do without a model or a microphone.

## Samples

[[MicSamples]] copies the most recent samples into an array of [[Single]] values. It takes the number of samples, from 1 to 16000. A count outside the range raises runtime error 5. Without a microphone the array holds zeros.

[[MicLevel]] gives the loudness of the microphone as a number from 0 to 1. It returns -1 when the program has no microphone to read.

```basic title="Samples without a microphone"
Dim m() As Single = MicSamples(4)
Print UBound(m) - LBound(m) + 1 & " " & m(0) & " " & m(1) & " " & m(2) & " " & m(3)
Try
    m = MicSamples(0)
    Print "no error"
Catch e As RuntimeError
    Print "samples " & e.Number
End Try
```
```output
4 0 0 0 0
samples 5
```

## Live image

[[CamRequest]] asks for the camera with an optional width and height. The width must lie between 16 and 1280 and the height between 16 and 960. A size outside the range raises runtime error 5. The default is 640 by 480. A frame is scaled down to fit into that size, and it is never enlarged. When the player allows the camera, the camera starts. [[CamOn]] only tells whether the camera is on, and [[CamOff]] turns it off for the rest of the run.

[[CamImage]] returns the handle of the live picture. It is the same handle every time. Before the first frame arrives, the picture is black and 640 by 480. While the camera is on, the picture updates with each frame and takes the size of the frame. [[CamFrame]] counts the frames that have arrived. [[CamWidth]] and [[CamHeight]] give the size of the camera's picture.

A live picture is a picture like any other, so you can read its pixels and draw it with [[DrawImage]]. [[CamSnapshot]] makes a still copy of the current frame, which has its own handle.

```basic title="Size of the live picture"
Dim cam As Integer = CamImage()
Print ImageWidth(cam) & " " & ImageHeight(cam) & " " & (CamImage() = cam) & " " & CamWidth() & " " & CamHeight()
Dim px(,) As Integer = ImagePixels(cam)
Print UBound(px, 1) & " " & UBound(px, 2) & " " & px(0, 0) & " " & px(479, 639)
```
```output
640 480 True 640 480
479 639 0 0
```

[[FreeImage]] on the live picture raises runtime error 5. The live picture belongs to the camera, so keep the handle and free only the snapshots that you make yourself.

The demo "Lens" (order 53 in the example library) takes its pictures from this camera. Its `SPACE` key makes a snapshot with [[CamSnapshot]] and sends it to the vision model, as chapter [[ai-models]] describes. Without a camera the demo says so and keeps its prepared pictures.

## Pixels

Every picture is a grid of pixels. [[ImagePixels]] copies all pixels of a picture into a two-dimensional array of [[Integer]] values, one value per pixel. [[SetImagePixels]] writes such an array back to the picture. [[SetPixel]] changes one pixel, and [[GetPixel]] reads one pixel. A colour is one number.

A new picture from [[CreateImage]] starts transparent, and [[ImagePixels]] shows its pixels as -1. An array for [[SetImagePixels]] must have exactly the size of the picture. An array with another size, or an array whose bounds do not start at 0, raises runtime error 5.

```basic title="Set and read pixels"
Dim img As Integer = CreateImage(3, 2)
Dim px(,) As Integer = ImagePixels(img)
Print UBound(px, 1) & " " & UBound(px, 2) & " " & LBound(px, 1) & " " & LBound(px, 2)
Print px(0, 0) & " " & px(1, 2)
SetPixel img, 1, 0, &HFF8000
SetPixel img, 2, 1, 5
px = ImagePixels(img)
Print px(0, 1) & " " & px(1, 2) & " " & px(1, 0)
Dim w(1, 2) As Integer
w(0, 0) = -5
w(0, 1) = &H1FF00FF
w(0, 2) = 0
w(1, 0) = &H123456
w(1, 1) = -1
w(1, 2) = &HFFFFFF
SetImagePixels img, w
Print GetPixel(img, 0, 0) & " " & GetPixel(img, 1, 0) & " " & GetPixel(img, 2, 0)
Print GetPixel(img, 0, 1) & " " & GetPixel(img, 1, 1) & " " & GetPixel(img, 2, 1)
```
```output
1 2 0 0
-1 -1
16744448 5 -1
-1 16711935 0
1193046 -1 16777215
```

## Polygons

[[FillPolygon]] paints the inside of a polygon, and [[Polygon]] draws its outline. Both take an array of [[Vec2]] values, which are the corners in order, and a colour. The array may use any index range. The polygon may be concave, but its edges must not cross each other, because the two graphics devices may fill crossed edges differently. A polygon with fewer than three points draws nothing. An array with more than 4096 points raises runtime error 5.

```basic title="Fill a square and test the limit"
Screen 64, 48
Dim sq(3) As Vec2
sq(0) = Vec2(2, 2)
sq(1) = Vec2(30, 2)
sq(2) = Vec2(30, 20)
sq(3) = Vec2(2, 20)
FillPolygon sq, &HFF0000
Polygon sq, &HFFFFFF
Print "square done"
Dim big(4096) As Vec2
Dim i As Integer
For i = 0 To 4096
    big(i) = Vec2(i Mod 60, i \ 60)
Next
Try
    FillPolygon big, 1
    Print "no error"
Catch e As RuntimeError
    Print "4097 points " & e.Number
End Try
```
```output
square done
4097 points 5
```

## When there is no device

A device can be missing or refused, and the program must go on in that case. The statements then answer with neutral values:

- [[MicRequest]] and [[CamRequest]] give False when the player denies the device, when no device is found, or when the page is not a secure context.
- [[MicRecord]] gives 0, and [[MicSamples]] gives an array of zeros.
- [[MicLevel]] gives -1.
- [[CamImage]] still gives a picture, so drawing code can run without a camera. The picture stays black until a frame arrives.

The program below runs without a microphone and shows these neutral values:

```basic title="Without a microphone"
Print MicRequest() & " " & MicOn()
Print MicRecord(1) & " " & MicStop() & " " & MicUtterance()
Dim m() As Single = MicSamples(4)
Print UBound(m) - LBound(m) + 1 & " " & m(0) & " " & m(1) & " " & m(2) & " " & m(3)
```
```output
False False
0 0 0
4 0 0 0 0
```

[[MicRecord]] raises runtime error 5 only for a time outside the range. A missing device gives 0, so test the result before you use the clip, and tell the player what is missing.

Inside a [[threads|Thread]], a microphone or camera call raises runtime error [[rt73]], "Advanced feature unavailable", in the browser and in the Go interpreter. Make these calls in the main program.

The demo "Hall of Mirrors" (order 49 in the example library) bends the camera picture through six mirrors. The demo asks for the camera once, right after it has drawn its first picture, and the C key turns the camera on and off. Without a camera, a chrome ball and a walking silhouette play the part, so the demo still runs.

## In exported apps

A standalone HTML app uses the same consent bar as the IDE, and its toolbar holds a microphone button and a camera button that stay hidden until the program needs the device. The answer of the player holds for the run. A desktop or Android app differs in two ways:

- A desktop or Android app cannot use the camera. [[CamRequest]] gives False at once, and no consent bar appears.
- Whether the window of the app may use the microphone depends on the web view that shows it. This handbook has not verified that for every system, so test the microphone on each system that you support.

A desktop or Android app has no top bar. Its buttons (microphone, camera, Restart, Stop and Full screen) sit behind the status line at the bottom of the window. Click the status line to expand them. Chapter [[ide]] describes the export formats.

## Summary

- A program asks with [[MicRequest]] or [[CamRequest]], and the player answers in a consent bar. Deny holds for the run.
- [[MicRecord]] makes a clip of 0.1 to 30 seconds. [[MicUtterance]] gives a finished phrase and never waits.
- [[MicSamples]] and [[MicLevel]] read the sound. [[CamImage]] gives a live picture, and [[CamSnapshot]] makes a still copy.
- Pixel arrays must match the size of the picture, and a polygon may have at most 4096 points. A wrong size raises runtime error 5.
- A program without a device goes on with the neutral values from the section "When there is no device".
