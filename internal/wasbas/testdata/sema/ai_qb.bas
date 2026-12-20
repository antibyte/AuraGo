'$DIALECT: QB
' ai_qb: the AI names, Tool and When are not part of QB (WB4103).
DIM u AS Understanding ' expect: WB4103 @3:10
Understand "open the door" ' expect: WB4103 @4:1
x = AiReady ' expect: WB4103 @5:5
AiContext "today is monday" ' expect: WB4103 @6:1
DIM a(1) AS SINGLE
DIM b(1) AS SINGLE
v = Similarity(a(), b()) ' expect: WB4103 @9:5
Tool SUB Open (item$) ' expect: WB4103 @10:1
END SUB
SUB Plain (item$) When "x" ' expect: WB4103 @12:19
END SUB
x = LlmReady() ' expect: WB4103 @14:5
