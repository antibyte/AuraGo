' p7_threads: Thread as a statement and an expression, a qualified target, Parallel For with Step and Next v, calls of a Sub named Thread
Thread Worker(1, "a")
Dim t = Thread Calc(2)
Dim u = Thread Lib.Calc(3)
Print (Thread Calc(4)).Result
Parallel For y = 0 To 9 Step 2
    img(y) = y
Next y
Thread(5)
Call Thread(6)
