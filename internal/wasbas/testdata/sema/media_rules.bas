' media_rules: devices and the media prelude stay out of threads (WB2603).
Function Listens(n As Integer) As Integer
    If MicOn() Then Return 1
    Return n
End Function
Function Reads(n As Integer) As Integer
    Dim p(,) As Integer = ImagePixels(n)
    Return p(0, 0)
End Function
Dim a = Thread Listens(1) ' expect: WB2603 @10:9
Dim b = Thread Reads(1) ' expect: WB2603 @11:9
