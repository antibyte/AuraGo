Public Function ImagePixels(img As Integer) As Integer(,)
    Dim sample(,) As Integer
    Return __ParDecode(sample, __MediaImagePixels(img), 0)
End Function

Public Sub SetImagePixels(img As Integer, pixels(,) As Integer)
    __MediaSetImagePixels(img, __ParEncode(pixels))
End Sub

Public Sub Polygon(points() As Vec2, color As Integer)
    __MediaPolygon(__ParEncode(points), color, 0)
End Sub

Public Sub FillPolygon(points() As Vec2, color As Integer)
    __MediaPolygon(__ParEncode(points), color, 1)
End Sub

Public Function MicSamples(count As Integer) As Single()
    Dim sample() As Single
    Return __ParDecode(sample, __MediaMicSamples(count), 0)
End Function

Public Function SoundSamples(sound As Integer) As Single()
    Dim sample() As Single
    Return __ParDecode(sample, __MediaSoundSamples(sound), 0)
End Function
