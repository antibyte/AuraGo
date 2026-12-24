print("Your name?")
try:
    print("hello", input())
except EOFError:
    print("end of the input")
