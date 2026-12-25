"""One error that is handled and one that is not."""


def parse(text):
    return int(text)  # raises


try:
    parse("no number")
except ValueError as problem:
    print("handled:", problem)
parse("again")
