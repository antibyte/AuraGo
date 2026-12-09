' exc_message_override_throws: an uncaught exception whose Message override throws still ends with error 1000
' expect-error: 1000 @ 12
Class MyEx
    Inherits Exception
    Public Overrides ReadOnly Property Message As String
        Get
            Throw New Exception("inner")
        End Get
    End Property
End Class
Print "start"
Throw New MyEx()
