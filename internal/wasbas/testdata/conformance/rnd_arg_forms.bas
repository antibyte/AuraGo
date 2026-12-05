' rnd_arg_forms: Rnd(x) with x < 0 reseeds, x = 0 repeats the last value, x > 0 draws the next one
Dim a As Double, b As Double, c As Double, d As Double
a = Rnd(-7)
b = Rnd(-7)
Print "reseed equal:"; a = b
c = Rnd(1)
Print "next differs:"; c <> b
d = Rnd(0)
Print "repeat equal:"; d = c
Randomize (-7)
Print "Randomize -7 = Rnd(-7):"; Rnd() = a
