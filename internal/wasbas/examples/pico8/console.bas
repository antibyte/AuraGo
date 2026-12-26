' console.bas - library, transport and editor state. Only the guest owns live RAM.
Import Values
Import VM
Import Hardware
Import Tracker
Import Cartridge
Import Roms
Import Writer
Import Studio
Import Sequencer

Dim page As Integer, paused As Boolean, modal As Boolean, last As Integer
Dim current As Integer, title As String, replaceId As Integer = -1
Dim srcStart As Integer, srcTail As String, codePage As Integer
Dim lastStatus As String, firstFrame As Boolean

Sub StatusText(s As String)
    If s = lastStatus Then Return
    lastStatus = s
    GuiSet "Status","Caption",Left(s,110)
End Sub
Sub FocusPad()
    If page<>1 Then GuiSet "Display","Focus","1"
End Sub
Sub Hints(a As String,b As String)
    GuiSet "HintA","Caption",a
    GuiSet "HintB","Caption",b
End Sub

Sub Transport()
    Dim action As String = "Pause", audio As String = "Mute", actionIcon As String = "play"
    If paused Or stopped Then action = "Resume"
    If page>0 Or failure<>"" Then action = "Run"
    If page=1 And (srcStart>1 Or Len(srcTail)>0) Then action = "Next page"
    If action="Pause" Then actionIcon="pause"
    If action="Next page" Then actionIcon="forward"
    GuiSet "HoldBtn","Caption",action
    GuiSet "HoldBtn","Icon",actionIcon
    If muted Then audio = "Unmute"
    If waitingForAudio Then audio = "Enable sound"
    GuiSet "Sound","Caption",audio
    If audio="Mute" Then GuiSet "Sound","Icon","mute" Else GuiSet "Sound","Icon","volume"
    GuiSet "NowPlaying","Caption",Left(title,24)
    Select Case page
        Case 0
            Select Case current
                Case 1
                    Hints "Left / Right    Steer","Z   Race      X   Boost"
                Case 2
                    Hints "Left / Right    Move","Z   Jump twice    /    Pick fruit"
                Case 3
                    Hints "Left / Right    Pilot","Z   Fire      X   Burst"
                Case Else
                    Hints "Arrows    D-pad    /    Z + X","Player 2    ESDF    /    A + Q"
            End Select
        Case 1
            Hints "Lua    /    Page " & codePage,"Restart to run your changes."
        Case 2
            Hints "Pick a sprite on the right.","Choose ink, then draw."
        Case 3
            Hints "Pick a tile below the map.","Use Map arrows to pan."
        Case 4
            Hints "Paint pitches on the grid.","Adjust speed and voice."
        Case 5
            Hints "Arrange up to four voices.","Use Play song to preview."
    End Select
End Sub

Sub StoreCode()
    If page<>1 Then Return
    Dim s As String = Left(sourceCode,srcStart-1) & GuiGet("Editor","Text") & srcTail
    If s<>sourceCode Then dirty = True
    sourceCode = s
End Sub
Sub ShowCode()
    srcTail = Mid(sourceCode,srcStart+16384)
    GuiSet "Editor","Text",Mid(sourceCode,srcStart,16384)
    GuiSet "Editor","Visible","1"
End Sub
Sub PlayPage()
    page = 0
    GuiSet "Editor","Visible","0"
    GuiSet "Pages","Value","0"
    paused = False
    firstFrame = True
    last = Millisecs()
    If Len(sourceCode)>65535 Then
        failure = "Lua exceeds 65535 characters"
    Else
        BootLua sourceCode
    End If
    Transport
    FocusPad
End Sub

Public Sub RestartGame()
    waitingForAudio = False
    StoreCode
    PlayPage
End Sub

Public Sub SwitchPage(n As Integer)
    If n=page Then Return
    waitingForAudio = False
    StoreCode
    Silence
    If n=0 Then
        PlayPage
        Return
    End If
    GuiSet "Editor","Visible","0"
    page = n
    If n=1 Then
        srcStart = 1
        codePage = 1
        ShowCode
    End If
    Transport
    FocusPad
    StatusText "Studio    /    Save .p8 keeps your changes. Play restarts the cartridge."
End Sub

Public Sub PauseGame()
    If page=1 And (srcStart>1 Or Len(srcTail)>0) Then
        StoreCode
        srcStart = Len(sourceCode)-Len(srcTail)+1
        codePage += 1
        If Len(srcTail)=0 Then
            srcStart = 1
            codePage = 1
        End If
        ShowCode
    ElseIf page>0 Or failure<>"" Then
        RestartGame
    Else
        If stopped Then paused = True
        stopped = False
        paused = Not paused
        If paused Then Quiet
        last = Millisecs()
    End If
    Transport
    FocusPad
End Sub

Public Sub ToggleAudio()
    If waitingForAudio Then waitingForAudio = False Else muted = Not muted
    If muted Then Quiet
    Transport
    FocusPad
End Sub

Function CanReplace(id As Integer) As Boolean
    StoreCode
    If dirty And replaceId<>id Then
        replaceId = id
        StatusText "Unsaved edits    /    Save .p8 or repeat the action to discard."
        Return False
    End If
    replaceId = -1
    Return True
End Function

Sub Highlight(n As Integer,name As String,accent As String)
    GuiSet name,"BackColor","#263049"
    GuiSet name,"ForeColor","#DAE4FC"
    If n=current Then
        GuiSet name,"BackColor",accent
        GuiSet name,"ForeColor","#131A31"
    End If
End Sub

Sub StartCart(id As Integer,name As String)
    If title<>"" Then waitingForAudio = False
    current = id
    title = name
    dirty = False
    selectedTile = 1
    scrollX = 0
    scrollY = 0
    Highlight 1,"Wake","#FFAC72"
    Highlight 2,"Harvest","#54E3BD"
    Highlight 3,"Relay","#65CFFF"
    PlayPage
End Sub

Public Sub Game(id As Integer)
    If Not CanReplace(id) Then Return
    If Not ReadCartridge("demo.p8",GameCart(id)) Then Return
    If id=1 Then StartCart id,"Neon Wake"
    If id=2 Then StartCart id,"Moon Orchard"
    If id=3 Then StartCart id,"Relay Zero"
End Sub

Public Sub BlankCart()
    Dim nl As String = Chr(10)
    If Not CanReplace(4) Then Return
    If ReadCartridge("new.lua","function _draw()" & nl & " cls(1)" & nl & " print('hello!',52,62,7)" & nl & "end" & nl) Then
        StartCart 0,"Untitled"
        GuiSet "Pages","Value","1"
        SwitchPage 1
    End If
End Sub

Public Sub OpenPicker()
    If Not CanReplace(5) Then Return
    modal = True
    Quiet
    GuiSet "Files1","Title","Open    /    .p8    .p8.png    .rom    .lua"
    GuiSet "Files1","Accept",".p8,.png,.rom,.lua"
    GuiSet "Files1","Format","Binary"
    GuiSet "Files1","Action","Import"
End Sub

Public Sub FileDone(s As String)
    If s="Cartridge saved" Then dirty = False
    modal = False
    StatusText s
    FocusPad
End Sub

Public Sub LocalCart(name As String,s As String)
    Dim previous As String = failure
    modal = False
    If ReadCartridge(name,s) Then
        StartCart 0,name
    Else
        FileDone failure
        failure = previous
    End If
    GuiSet "Files1","Result",""
End Sub

Public Sub ExportCart()
    Dim s As String, i As Integer
    StoreCode
    If Len(sourceCode)>65535 Then
        StatusText "Shorten Lua to 65535 characters before export."
        Return
    End If
    modal = True
    Quiet
    s = CartText()
    GuiSet "Files1","Title","Save cartridge    /    .p8"
    GuiSet "Files1","Format","P8"
    GuiSet "Files1","Text",Left(s,16384)
    For i = 1 To 7
        GuiSet "Files1","Part" & Trim(Str(i)),Mid(s,1+16384*i,16384)
    Next
    GuiSet "Files1","Action","Export"
End Sub

Public Sub ConsoleFrame(warm As Boolean)
    Dim nowMs As Integer = Millisecs(), i As Integer, wasStopped As Boolean = stopped
    If modal Or page=1 Then Return
    If KeyHit(KEY_M) Then ToggleAudio
    If page>1 Then
        mx = MouseX()
        my = MouseY()
        tapped = MouseHit(1)
        drag = tapped Or MouseDown(1)
        If page=2 Then SpritePage
        If page=3 Then MapPage
        If page>=4 Then AudioPage page=5
        Return
    End If
    For i = 1 To 3
        If KeyHit(KEY_1+i-1) Then Game i
    Next
    If KeyHit(KEY_P) Then PauseGame
    If wantsReset Then PlayPage
    If failure="" And Not paused And Not stopped And (warm Or firstFrame Or nowMs-last>=1000\hz) Then
        last = nowMs
        firstFrame = False
        PollPad
        If waitingForAudio And (ram(&H5F4C)<>0 Or ram(&H5F4D)<>0 Or MouseHit(1)) Then ToggleAudio
        RunTick
        Present
        DrawSprite bitmap,256,256,0,4
        If failure<>"" Or stopped<>wasStopped Then Transport
        If frameNo=1 Then StatusText "Playing    /    " & title & "    /    " & hz & " Hz    /    Select a cartridge or open a local file."
    End If
    If failure<>"" Then
        Cls &H101427
        TextSize 21
        LabelAt 24,180,"CARTRIDGE ERROR",&HFF8298
        TextSize 14
        LabelAt 24,227,Left(failure,52)
        LabelAt 24,253,Mid(failure,53,52)
        LabelAt 24,302,"Edit the code or choose another cartridge.",&H8ECCFA
        StatusText failure
    ElseIf stopped Or paused Then
        Rect 175,224,162,64,&H101427
        TextSize 19
        LabelAt 218,244,"PAUSED",&H8DEDDC
        StatusText "Paused    /    P to resume"
    ElseIf lastStatus="Paused    /    P to resume" Then
        StatusText "Playing    /    " & title
    End If
End Sub
