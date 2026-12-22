"""Original landscape and vegetation. Deterministic facets, metric connectors."""
from architecture import architecture
from terrain import landscape
from flora import vegetation


def environment(entry):
    if entry['category']=='props':
        from props import props
        return props(entry)
    return {'architecture':architecture,'landscape':landscape,'vegetation':vegetation}[entry['category']](entry)
