' num_bool_logic: logic on Booleans gives Booleans; mixing with integers uses -1 and 0
Dim t As Boolean = True
Dim f As Boolean = False
Print t And f
Print t Or f
Print t Xor t
Print Not f
Print t And 6
Print CInt(t)
Print f Or 0
