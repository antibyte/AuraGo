' rnd_start_seed: the program starts seeded with 0.0; Randomize without an argument seeds from the virtual Timer
Dim first As Double = Rnd()
Dim t As Double
Randomize 0
Print "start = seed 0:"; Rnd() = first
Randomize
Print "timer seed at 0 s:"; Rnd() = first
Sleep 1500
Randomize
t = Rnd()
Randomize 1.5
Print "timer seed at 1.5 s:"; Rnd() = t
