---
id: reference-h
title: HideEntity
summary: The builtin HideEntity, with its form, rules and examples.
---

This part of the reference covers every builtin whose name starts with H. Each entry gives the form, the rules and an
example.

## HideEntity {#ref-hideentity}

{{signatures HideEntity}}

Hides an entity and everything below it. A hidden entity is not drawn, and [[CameraPick]] does not hit it.

#### Parameters
- *entity* — the handle of an entity.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- [[ShowEntity]] shows the entity again. The handle stays valid all the time.
- Hiding stops only the drawing. A body still moves and collides, a sound from [[EmitSound]] still plays, and the
  transform builtins still work.
- A hidden light gives no light, and the particles of a hidden emitter are not drawn.
- The children of a hidden entity stay hidden, even when [[ShowEntity]] shows one of them.
- The interpreter and the Node model mode record the visibility only.

#### Example
```basic
' A door that hides and comes back
Dim door As Integer = CreateCube()
HideEntity door
ShowEntity door
Print "door " & door & " is back"
```
```output
door 1 is back
```

```basic runtime-error=5
' A freed entity cannot be hidden
Dim door As Integer = CreateCube()
FreeEntity door
HideEntity door
```

#### See also
[[ShowEntity]] · [[EntityAlpha]] · [[FreeEntity]] · [[3d-scenes]]
