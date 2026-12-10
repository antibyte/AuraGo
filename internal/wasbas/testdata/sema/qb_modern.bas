' qb_modern: the QB-only forms in a file of the default dialect give WB4004 (P4b A5).
Option Base 1 ' expect: WB4004 @2:8
Dim n% As Integer ' expect: WB4004 @3:5
GoSub Done ' expect: WB4004 @4:1
On 1 GoTo Done ' expect: WB4004 @5:1
Done:
