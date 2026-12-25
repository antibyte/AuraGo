---
id: reference-m
title: Map to MyBase
summary: The classes Map, Material and Mesh and the builtins, keywords and prelude procedures from Max to MyBase, with their forms, rules and examples.
---

This part of the reference covers every builtin, keyword and prelude class whose name starts with M. Each entry gives
the form, the rules and an example. The members of `Map`, `Material` and `Mesh` have their own entries under their
classes. [[MoveParticleZone]] belongs to the 2D particle engine of chapter [[particles]].

## Map {#cls-map}

*Type*

```syntax
Dim name As New Map(Of K, V)
name(key) = value
```

A `Map(Of K, V)` stores one value of type `V` for each key of type `K`. It is a prelude class, so it needs no import.
Writing a value for a key that is already in the map replaces the old value and does not add a second entry. Reading a
key that is not in the map raises runtime error 9 (Subscript out of range), so check with [[Map.ContainsKey]] or read
with [[Map.GetOrDefault]] when the key may be missing. The chapter [[collections]] shows maps in use, and [[generics]]
explains the `Of` type parameters.

#### Remarks
- The key type `K` must be a number (`Integer`, `Long`, `Single` or `Double`), a `Boolean`, a `String` or an enum.
  Two keys are the same when they are equal, and `"A"` and `"a"` are two different keys.
- The map keeps its entries in insertion order. A key that is replaced keeps its place, and a key that is removed and
  added again moves to the end. [[Map.Keys]] and [[Map.Values]] return the entries in this order.
- `Count` is the number of entries. [[Map.Clear]] removes all of them.
- The average cost of [[Map.Item]], [[Map.ContainsKey]], [[Map.GetOrDefault]] and [[Map.Remove]] does not grow with the
  number of entries. [[Map.Keys]], [[Map.Values]] and `For Each` over them take time that grows with the number of
  entries, because each call builds a new list.
- A new map has room for 8 entries before it needs more storage.
- To visit the entries, walk [[Map.Keys]] or [[Map.Values]] with `For Each`, as the example of [[Map.Keys]] shows. A `For
  Each` over the map itself uses its `Item` property with the loop index, so it does not visit the entries by their keys.

#### Example
```basic
' A map from a name to a score: each key is stored once
Dim scores As New Map(Of String, Integer)
scores("Ada") = 90
scores("Linus") = 75
scores("Ada") = 95
Print "Ada: " & scores("Ada")
Print "entries: " & scores.Count
Print "Grace is listed: " & scores.ContainsKey("Grace")
```
```output
Ada: 95
entries: 2
Grace is listed: False
```

#### See also
[[collections]] · [[generics]] · [[List]] · [[Set]] · [[Queue]] · [[Stack]] · [[Map.New]] · [[Map.Item]] · [[Map.Keys]]

### Map.New {#cls-map-new}

```syntax
Dim name As New Map(Of K, V)
```

Creates an empty map. The constructor takes no arguments.

#### Parameters
None. The type parameters *K* and *V* are given in the `Of` list of the declaration, as in `New Map(Of String, Integer)`.

#### Errors
None.

#### Remarks
- A new map has no entries, so `Count` is 0 and every key is missing.
- Use `Dim name As New Map(Of K, V)`, which creates the map at the declaration. A variable that is only declared as
  `Dim name As Map(Of K, V)` holds `Nothing` until you assign a map to it.

#### Example
```basic
' A new map is empty until the program adds an entry
Dim capitals As New Map(Of String, String)
Print "entries at the start: " & capitals.Count
capitals("France") = "Paris"
Print "entries after one add: " & capitals.Count
```
```output
entries at the start: 0
entries after one add: 1
```

#### See also
[[Map]] · [[Map.Clear]] · [[classes]]

### Map.Clear {#cls-map-clear}

```syntax
name.Clear()
```

Removes every entry of the map.

#### Parameters
None.

#### Errors
None.

#### Remarks
- After `Clear`, `Count` is 0 and every key is missing. The map can be used again at once.
- `Keys()` and `Values()` return empty lists after `Clear`.

#### Example
```basic
' Clear empties the map; the keys are gone, and the map is still usable
Dim seen As New Map(Of String, Boolean)
seen("door") = True
seen("window") = True
seen.Clear()
Print "entries: " & seen.Count
Print "door is known: " & seen.ContainsKey("door")
seen("roof") = True
Print "entries after an add: " & seen.Count
```
```output
entries: 0
door is known: False
entries after an add: 1
```

#### See also
[[Map]] · [[Map.Count]] · [[Map.Keys]]

### Map.ContainsKey {#cls-map-containskey}

```syntax
name.ContainsKey(key)
```

Tells whether the map has an entry for *key*.

#### Parameters
- *key* — a value of the key type `K`.

#### Returns
A `Boolean`: `True` when the key has an entry, even when its value is 0 or an empty string, and `False` otherwise.

#### Errors
None.

#### Remarks
- `ContainsKey` does not add the key and does not change the map.
- Use it before `name(key)` when the key may be missing, because reading a missing key raises runtime error 9.

#### Example
```basic
' An entry with the value 0 is still an entry
Dim counts As New Map(Of String, Integer)
counts("apples") = 0
Print "apples: " & counts.ContainsKey("apples")
Print "pears: " & counts.ContainsKey("pears")
```
```output
apples: True
pears: False
```

#### See also
[[Map]] · [[Map.GetOrDefault]] · [[Map.Item]] · [[Map.Remove]]

### Map.Count {#cls-map-count}

```syntax
name.Count
```

A read-only `Integer` property with the number of entries in the map.

#### Parameters
None. `Count` is a property, so write it without parentheses.

#### Errors
None.

#### Remarks
- `Count` changes when an entry is added, removed or cleared. Adding a key that is already there does not change it.
- [[Map.Keys]] and [[Map.Values]] give one list entry for each `Count`, so the lists and the count always agree.

#### Example
```basic
' Count follows the number of distinct keys, not the number of writes
Dim hits As New Map(Of String, Integer)
hits("home") = 1
hits("home") = 2
hits("about") = 1
Print "distinct pages: " & hits.Count
```
```output
distinct pages: 2
```

#### See also
[[Map]] · [[Map.Clear]] · [[Map.Keys]] · [[Queue.Count]]

### Map.GetOrDefault {#cls-map-getordefault}

```syntax
name.GetOrDefault(key, fallback)
```

Returns the value stored for *key*, or *fallback* when the map has no entry for it.

#### Parameters
- *key* — the key to look up, of type `K`.
- *fallback* — the value to return when the key is missing, of type `V`.

#### Returns
A value of type `V`: the stored value, or *fallback*.

#### Errors
None. A missing key does not raise an error.

#### Remarks
- `GetOrDefault` does not add the key. The map is unchanged after the call.
- Unlike `name(key)`, which raises runtime error 9 for a missing key, this method is the safe way to read a value that may
  be missing.

#### Example
```basic
' GetOrDefault reads a price, or a fallback for a missing one
Dim prices As New Map(Of String, Double)
prices("tea") = 2.5
Print "tea: " & prices.GetOrDefault("tea", 0)
Print "coffee: " & prices.GetOrDefault("coffee", 3)
Print "entries: " & prices.Count
```
```output
tea: 2.5
coffee: 3
entries: 1
```

#### See also
[[Map]] · [[Map.ContainsKey]] · [[Map.Item]]

### Map.Item {#cls-map-item}

```syntax
name(key)
name(key) = value
```

The default property of the map. `name(key)` reads the value for *key*, and `name(key) = value` stores one.

#### Parameters
- *key* — the key of type `K`.
- *value* — the value of type `V` to store. Assigning to a key that is already there replaces its value.

#### Returns
Reading gives the value of type `V` that is stored for *key*.

#### Errors
- Runtime error 9 (Subscript out of range) when *key* has no entry and the map is read. Writing a missing key adds it and
  raises no error.

#### Remarks
- Writing `name(key) = value` adds the entry when the key is new and replaces the value when it is not. Compound
  assignments such as `name(key) += 1` read and write the value in one statement.

#### Example
```basic
' Writing adds or replaces; reading a missing key is runtime error 9
Dim stock As New Map(Of String, Integer)
stock("apple") = 3
stock("apple") += 2
Print "apples: " & stock("apple")
Try
    Print "pears: " & stock("pear")
Catch e As RuntimeError
    Print "error " & e.Number & ": " & e.Message
End Try
```
```output
apples: 5
error 9: Subscript out of range
```

#### See also
[[Map]] · [[Map.GetOrDefault]] · [[Map.ContainsKey]] · [[RuntimeError]] · [[exceptions]]

### Map.Keys {#cls-map-keys}

```syntax
name.Keys()
```

Returns a list of all keys of the map, in insertion order.

#### Parameters
None.

#### Returns
A new `List(Of K)` that holds the keys of the map at the time of the call.

#### Errors
None.

#### Remarks
- The list is a copy. Adding to it or removing from it does not change the map, and a later change to the map does not
  change the list.
- An empty map gives an empty list.
- Keys are listed in the order in which they were added, as [[Map]] describes. A replaced key keeps its place.
- A `For Each` loop over the list visits each key once. Use it to walk a map.

#### Example
```basic
' Walk a map through its keys; a replaced key keeps its place
Dim ages As New Map(Of String, Integer)
ages("Ada") = 36
ages("Alan") = 41
ages("Ada") = 37
For Each name As String In ages.Keys()
    Print name & " is " & ages(name)
Next
```
```output
Ada is 37
Alan is 41
```

#### See also
[[Map]] · [[Map.Values]] · [[For|For Each]] · [[collections]]

### Map.Remove {#cls-map-remove}

```syntax
name.Remove(key)
```

Removes the entry for *key* and tells whether there was one.

#### Parameters
- *key* — the key of type `K` to remove.

#### Returns
A `Boolean`: `True` when the entry existed and was removed, and `False` when the key was not in the map.

#### Errors
None. Removing a missing key is not an error.

#### Remarks
- After `Remove`, the key is missing, so reading it raises runtime error 9 and `ContainsKey` gives `False`.
- A removed key that is added again goes to the end of the insertion order.

#### Example
```basic
' Remove reports whether the key was there
Dim roles As New Map(Of String, String)
roles("ann") = "editor"
Print "first remove: " & roles.Remove("ann")
Print "second remove: " & roles.Remove("ann")
Print "entries: " & roles.Count
```
```output
first remove: True
second remove: False
entries: 0
```

#### See also
[[Map]] · [[Map.ContainsKey]] · [[Map.Clear]]

### Map.Values {#cls-map-values}

```syntax
name.Values()
```

Returns a list of all values of the map, in the same order as [[Map.Keys]].

#### Parameters
None.

#### Returns
A new `List(Of V)` that holds the values of the map at the time of the call.

#### Errors
None.

#### Remarks
- The list is a copy, as for `Keys()`. Changing it does not change the map.
- Position *i* of `Values()` belongs to position *i* of `Keys()`, so the two lists can be read together.

#### Example
```basic
' Keys and Values are in the same order, so they pair up by position
Dim pets As New Map(Of Integer, String)
pets(3) = "cat"
pets(1) = "dog"
Dim keys As List(Of Integer) = pets.Keys()
Dim names As List(Of String) = pets.Values()
Dim i As Integer
For i = 0 To names.Count - 1
    Print "key " & keys(i) & ": " & names(i)
Next
```
```output
key 3: cat
key 1: dog
```

#### See also
[[Map]] · [[Map.Keys]] · [[List]]

## Material {#cls-material}

*Class*

```syntax
Dim *name* As New Material()
```

A `Material` collects the look of a surface in one object, so the same look can go onto many entities. Set its fields,
then call `ApplyTo` for each entity. `Material` is part of the prelude, so a program uses it without an `Import`.

| Field | Default | Set by `ApplyTo` with |
|---|---|---|
| `Color` | `&HFFFFFF` (white) | [[EntityColor]] |
| `Metalness` | 0 | [[EntityPBR]] |
| `Roughness` | 0.5 | [[EntityPBR]] |
| `Emissive` | 0 (no glow) | [[EntityEmissive]] |
| `Glow` | 1 | [[EntityEmissive]], as the intensity |
| `Alpha` | 1 | [[EntityAlpha]] |
| `Map` | `Nothing` | [[EntityTexture]], slot `"color"` |

#### Remarks
- A `Material` is plain data. Changing a field later changes no entity until `ApplyTo` runs again.
- `ApplyTo` sets every value, so it also undoes earlier look settings of the entity. A `Map` of `Nothing` takes the
  colour texture off.
- The values are checked when `ApplyTo` calls the builtins. A wrong value, such as a `Roughness` of 2, raises runtime
  error [[rt5]] there.
- Each entity keeps its own copy of the look, so applying a material to one entity never changes another.

#### Example
```basic
' One wooden material for three crates
Dim wood As New Material()
wood.Color = RGB(150, 100, 60)
wood.Roughness = 0.8
Dim i As Integer
Dim crate As Mesh
For i = 0 To 2
    crate = Mesh.Cube()
    crate.Position(i * 1.5, 0.5, 0)
    wood.ApplyTo(crate)
Next
Print "last crate " & crate.Handle
```
```output
last crate 3
```

#### See also
[[Entity]] · [[Mesh]] · [[Texture]] · [[3d-look]]

### Material.New {#cls-material-new}

```syntax
New Material()
```

The constructor. It creates a material with the defaults of the table above. It takes no arguments.

#### Returns
A new `Material`.

#### See also
[[Material]] · [[Material.ApplyTo]]

### Material.Color {#cls-material-color}

```syntax
*material*.Color
```

A field: the colour of the surface, an `Integer` such as the result of [[RGB]]. The default is white.

#### See also
[[EntityColor]] · [[Material]]

### Material.Metalness {#cls-material-metalness}

```syntax
*material*.Metalness
```

A field: how metallic the surface is, a `Double` from 0 to 1. The default is 0.

#### See also
[[EntityPBR]] · [[Material.Roughness]]

### Material.Roughness {#cls-material-roughness}

```syntax
*material*.Roughness
```

A field: how rough the surface is, a `Double` from 0 (mirror) to 1 (matt). The default is 0.5.

#### See also
[[EntityPBR]] · [[Material.Metalness]]

### Material.Emissive {#cls-material-emissive}

```syntax
*material*.Emissive
```

A field: the glow colour, an `Integer`. The default 0 (black) means no glow.

#### See also
[[EntityEmissive]] · [[Material.Glow]]

### Material.Glow {#cls-material-glow}

```syntax
*material*.Glow
```

A field: the intensity of the glow, a `Double` of 0 or more. The default is 1. It matters only when `Emissive` is not
black.

#### See also
[[EntityEmissive]] · [[WorldBloom]]

### Material.Alpha {#cls-material-alpha}

```syntax
*material*.Alpha
```

A field: the opacity, a `Double` from 0 (invisible) to 1 (solid). The default is 1.

#### See also
[[EntityAlpha]] · [[Material]]

### Material.Map {#cls-material-map}

```syntax
*material*.Map
```

A field: the [[Texture]] for the colour slot, or `Nothing` for no texture. The default is `Nothing`.

#### See also
[[EntityTexture]] · [[Texture]]

### Material.ApplyTo {#cls-material-applyto}

```syntax
*material*.ApplyTo(*e*)
```

Gives an entity, and every mesh below it, the look of the material. It calls [[EntityColor]], [[EntityPBR]],
[[EntityEmissive]], [[EntityAlpha]] and [[EntityTexture]] in this order.

#### Parameters
- *e* — an [[Entity]], or an object of a class that inherits from it, such as a [[Mesh]]. `Nothing` raises runtime
  error [[rt91]] (Object variable not set).

#### Errors
- Runtime error [[rt5]] (Illegal function call) when a field is out of range, the `Map` texture was freed, or the
  entity was freed.

#### Example
```basic runtime-error=5
' ApplyTo checks the values: a roughness of 2 is too high
Dim m As New Material()
m.Roughness = 2
Dim cube As Mesh = Mesh.Cube()
m.ApplyTo(cube)
```

#### See also
[[Material]] · [[Entity]]

## Max {#ref-max}

{{signatures Max}}

Returns the larger of two numbers.

#### Parameters
- *a*, *b* — the two numbers to compare. They must be numbers: `Integer`, `Long`, `Single` or `Double`. `Max` is
  overloaded for each of these types, so both arguments should have the same type. For different types, convert one of
  them first, for example with `CDbl`.

#### Returns
The larger of *a* and *b*, with the type of the overload that the call uses. When both are equal, the value is the same
either way.

#### Errors
None at run time. A call with a `String` or a `Boolean` argument is a compile error WB2011, because no overload of `Max`
accepts it.

#### Remarks
- `Min` gives the smaller value, and the two are often used together to keep a value inside a range, as the example shows.
- `Max` compares the values and does not change them.

#### Example
```basic
' Min and Max keep a value between 0 and 100
Dim score As Integer = 130
Dim low As Integer = -5
Print "clamped high: " & Min(Max(score, 0), 100)
Print "clamped low: " & Min(Max(low, 0), 100)
Print "larger: " & Max(3, 7)
```
```output
clamped high: 100
clamped low: 0
larger: 7
```

#### See also
[[Min]] · [[Abs]] · [[math]]

## Me {#ref-me}

*Keyword*

```syntax
Me
Me.name
```

Inside a method, a property or a constructor of a class or TYPE, `Me` is the object that the member was called on.

#### Remarks
- `Me.name` reads or writes a member of the current object. Use it when a parameter or a local variable has the same name
  as a field, so that the field is the one you mean. Names are not case-sensitive, so `Count` and `count` are the same
  name, and `Me.Count` always means the field.
- `Me` is a reference to the object, not a copy. Returning `Me` lets a caller chain calls, and the caller then holds the
  same object.
- `Me` exists only inside an instance member. Used outside one, for example in a `Shared` member or in a procedure that is
  not a member, it is compile error WB2209.

#### Example
```basic
' Methods use fields through Me and return Me, so the result is the same object
Class Counter
    Public Count As Integer
    Function Add(n As Integer) As Counter
        Me.Count = Me.Count + n
        Return Me
    End Function
End Class
Dim c As New Counter
Dim same As Counter = c.Add(2).Add(3)
Print "count: " & c.Count
Print "same object: " & (same Is c)
```
```output
count: 5
same object: True
```

> [!QBASIC]
> QBasic has no classes and no `Me`. Visual Basic .NET has `Me` with the same meaning as in this entry.

#### See also
[[MyBase]] · [[classes]] · [[Nothing]] · [[WB2209]]

## Mesh {#cls-mesh}

*Class*

```syntax
Dim *name* As Mesh = Mesh.Cube()
Dim *name* As New Mesh(*handle*)
```

A `Mesh` holds the handle of an entity with a shape: a primitive, a built mesh or a loaded model. It inherits every
member of [[Entity]]. Its shared functions create the shapes, and its other members build, copy and animate them.
`Mesh` is part of the prelude, so a program uses it without an `Import`.

| Member | Builtin |
|---|---|
| `Cube`, `Sphere`, `Cylinder`, `Cone`, `Plane`, `Torus` | [[CreateCube]], [[CreateSphere]], [[CreateCylinder]], [[CreateCone]], [[CreatePlane]], [[CreateTorus]] |
| `Load`, `Build` | [[LoadMesh]], [[CreateMesh]] |
| `Vertex`, `Triangle` | [[AddVertex]], [[AddTriangle]] |
| `Copy` | [[CopyEntity]] |
| `Play` | [[Animate]] |

#### Remarks
- The shared functions are called on the class name, as in `Mesh.Sphere(32)`. Each returns a new `Mesh`.
- The path of `Load` passes through a variable, so the compiler does not check its extension. An unsupported one
  raises runtime error [[rt52]] instead of compile error [[WB6006]].
- The members raise the errors of their builtins.

#### Example
```basic
' Build a triangle with the class, and copy a cube
Dim tri As Mesh = Mesh.Build()
Print "vertices " & tri.Vertex(0, 0, 0) & " " & tri.Vertex(1, 0, 0) & " " & tri.Vertex(0, 1, 0)
tri.Triangle(0, 1, 2)
Dim box As Mesh = Mesh.Cube()
box.Position(2, 0, 0)
Dim twin As Mesh = box.Copy()
Print "twin " & twin.Handle & " at x " & twin.X
```
```output
vertices 0 1 2
twin 3 at x 2
```

#### See also
[[Entity]] · [[Material]] · [[3d-scenes]]

### Mesh.New {#cls-mesh-new}

```syntax
New Mesh(*handle*)
```

The constructor. It wraps an existing handle and creates no entity. The shared functions below call it.

#### Parameters
- *handle* — the handle of an entity, an `Integer`.

#### Returns
A new `Mesh`.

#### See also
[[Mesh]] · [[Entity.New]]

### Mesh.Cube {#cls-mesh-cube}

```syntax
Mesh.Cube()
```

Creates a cube with sides of 1 m, with [[CreateCube]], and returns it as a `Mesh`.

#### See also
[[CreateCube]] · [[Mesh]]

### Mesh.Sphere {#cls-mesh-sphere}

```syntax
Mesh.Sphere([*segments*])
```

Creates a sphere 1 m across, with [[CreateSphere]].

#### Parameters
- *segments* — an `Integer` from 3 to 128 that defaults to 24.

#### See also
[[CreateSphere]] · [[Mesh]]

### Mesh.Cylinder {#cls-mesh-cylinder}

```syntax
Mesh.Cylinder([*segments*])
```

Creates an upright cylinder 1 m high and 1 m across, with [[CreateCylinder]].

#### Parameters
- *segments* — an `Integer` from 3 to 128 that defaults to 24.

#### See also
[[CreateCylinder]] · [[Mesh]]

### Mesh.Cone {#cls-mesh-cone}

```syntax
Mesh.Cone([*segments*])
```

Creates a cone 1 m high with a base 1 m across, with [[CreateCone]].

#### Parameters
- *segments* — an `Integer` from 3 to 128 that defaults to 24.

#### See also
[[CreateCone]] · [[Mesh]]

### Mesh.Plane {#cls-mesh-plane}

```syntax
Mesh.Plane([*divisions*])
```

Creates a flat square of 1 by 1 m that faces up, with [[CreatePlane]].

#### Parameters
- *divisions* — an `Integer` from 1 to 256 that defaults to 1.

#### See also
[[CreatePlane]] · [[Mesh]]

### Mesh.Torus {#cls-mesh-torus}

```syntax
Mesh.Torus([*thickness*[, *segments*]])
```

Creates a ring 1 m across, with [[CreateTorus]].

#### Parameters
- *thickness* — the thickness of the tube in metres, above 0 and below 1. The default is 0.25.
- *segments* — an `Integer` from 3 to 128 that defaults to 32.

#### See also
[[CreateTorus]] · [[Mesh]]

### Mesh.Load {#cls-mesh-load}

```syntax
Mesh.Load(*path*)
```

Loads a model from the assets folder with [[LoadMesh]] and returns it as a `Mesh`.

#### Parameters
- *path* — the path of a `.glb`, `.gltf`, `.obj` or `.stl` file that starts with `assets/`.

#### Errors
- Runtime error [[rt52]] for a bad path or an unsupported extension, runtime error [[rt53]] for a missing file, and
  runtime error [[rt73]] for a model that needs a missing glTF extension.

#### Example
```basic runtime-error=53
' The checker has no asset files, so the file is not found
Dim ship As Mesh = Mesh.Load("assets/ship.glb")
```

#### See also
[[LoadMesh]] · [[Mesh]]

### Mesh.Build {#cls-mesh-build}

```syntax
Mesh.Build()
```

Creates an empty mesh for `Vertex` and `Triangle`, with [[CreateMesh]].

#### See also
[[CreateMesh]] · [[Mesh.Vertex]] · [[Mesh.Triangle]]

### Mesh.Vertex {#cls-mesh-vertex}

```syntax
*mesh*.Vertex(*x*, *y*, *z*[, *u*[, *v*]])
```

Adds a vertex to a mesh from `Build` and returns its index, with [[AddVertex]].

#### Parameters
- *x*, *y*, *z* — the position in metres.
- *u*, *v* — the texture coordinates, `Double` values that default to 0.

#### Returns
An `Integer`: the index of the vertex, counted from 0.

#### See also
[[AddVertex]] · [[Mesh.Triangle]]

### Mesh.Triangle {#cls-mesh-triangle}

```syntax
*mesh*.Triangle(*a*, *b*, *c*)
```

Adds a triangle of three vertex indexes to a mesh from `Build`, with [[AddTriangle]]. Its front is the side from which
the corners run counter-clockwise.

#### Parameters
- *a*, *b*, *c* — vertex indexes that `Vertex` returned.

#### See also
[[AddTriangle]] · [[Mesh.Vertex]]

### Mesh.ClipName {#cls-mesh-clipname}

`mesh.ClipName(index)` returns the name at the zero-based clip index, or an empty string.
See [[AnimationName]].

### Mesh.Copy {#cls-mesh-copy}

```syntax
*mesh*.Copy()
```

Copies the mesh with everything below it, with [[CopyEntity]], and returns the copy as a new `Mesh`.

#### Returns
A new `Mesh` for the copy, a top-level entity with the same position, rotation and scale.

#### Remarks
- A copy of a mesh from `Build` is a plain mesh, so `Vertex` and `Triangle` on the copy raise runtime error [[rt5]].

#### See also
[[CopyEntity]] · [[Mesh]]

### Mesh.Play {#cls-mesh-play}

```syntax
*mesh*.Play(*clip*[, *speed*])
```

Plays an animation clip of a loaded model in a loop, with [[Animate]]. Clip -1 stops it.

#### Parameters
- *clip* — the clip number, from 0, or -1 to stop.
- *speed* — the playing speed, a `Double` that defaults to 1.

#### Example
```basic runtime-error=5
' -1 stops a clip; a number below -1 is an error
Dim cube As Mesh = Mesh.Cube()
cube.Play(-2)
```

#### See also
[[Animate]] · [[AnimationCount]] · [[Mesh.Load]]

### Mesh.Playing {#cls-mesh-playing}

`mesh.Playing` is True while this instance's clip advances. See [[AnimationPlaying]].

### Mesh.PlayNamed {#cls-mesh-playnamed}

`mesh.PlayNamed(name [, speed, looping])` starts a clip by name. For example,
`mesh.PlayNamed("hit", 1, False)` plays once. See [[PlayAnimation]].

## MicLevel {#ref-miclevel}

{{signatures MicLevel}}

Reads the latest microphone level shared by the desktop.

#### Parameters
- *band* — 0 for overall level (default), 1 for bass, 2 for midrange or 3 for treble.

#### Returns
A `Double` from 0 to 1. Returns −1 for an invalid band, without a shared microphone or in the interpreter.

#### Errors
None. Reading the level never opens a permission prompt.

#### Remarks
The microphone button appears for builds that import this function. Click to enable it for this run.
The browser may require a secure connection and permission. Only four levels reach the program.
Click again, hide the browser tab or stop the run to end sharing.

#### Example
```basic
' The interpreter has no microphone.
Print MicLevel() < 0
```
```output
True
```

#### See also
[[SoundLevel]] · [[sound]]

## MicOff {#ref-micoff}

{{signatures MicOff}}

Turns the microphone off for this run. [[MicOn]] returns False afterwards. A [[MicRecord]] that is still waiting ends early and returns the sound recorded so far. The player can turn the microphone on again from the toolbar.

#### Parameters
None.

#### Errors
None. Calling `MicOff` when the microphone is already off does nothing.

#### Remarks
- A microphone the player turned off or denied stays off for the rest of the run, as [[MicRequest]] describes.

#### Example
```basic
' MicOff is safe without a microphone
MicOff
If MicOn() Then
    Print "microphone on"
Else
    Print "microphone off"
End If
```
```output
microphone off
```

#### See also
[[MicOn]] · [[MicRequest]] · [[MicRecord]]

## MicOn {#ref-micon}

{{signatures MicOn}}

Returns True while the microphone delivers sound.

#### Parameters
None.

#### Returns
A `Boolean`. It is False until [[MicRequest]] has been allowed, after [[MicOff]], and when there is no microphone.

#### Errors
None.

#### Remarks
- Use `MicOn` to check the microphone before a recording. A recording that starts while the microphone is off returns 0.

#### Example
```basic
If MicOn() Then
    Print "listening"
Else
    Print "silent"
End If
```
```output
silent
```

#### See also
[[MicRequest]] · [[MicOff]] · [[MicLevel]]

## MicRecord {#ref-micrecord}

{{signatures MicRecord}}

Records the next *seconds* of sound and returns the recording as a clip, a sound handle. The program waits until the recording has its full length, and then goes on.

#### Parameters
- *seconds* — the length of the recording, as a `Double` from 0.1 to 30.

#### Returns
An `Integer`: the handle of the clip, or 0 when the microphone is off. If the player turns the microphone off during the recording, the clip holds the sound recorded so far.

#### Errors
Runtime error 5 (Illegal function call) when *seconds* is below 0.1, above 30 or not a number.

#### Remarks
- A clip is a sound. [[PlaySound]] plays it and [[FreeSound]] releases it.
- The clip is mono, at 16 kHz. Sound stays on this device.
- [[MicStart]] and [[MicStop]] make a recording of unknown length, and [[MicUtterance]] returns the next spoken phrase.

#### Example
```basic
' Without a microphone MicRecord gives 0 and no clip
Dim clip As Integer = MicRecord(2)
Print "clip: " & clip
```
```output
clip: 0
```

```basic runtime-error=5
' A recording lasts from 0.1 to 30 seconds
Print MicRecord(0.05)
```

#### See also
[[MicStop]] · [[MicUtterance]] · [[PlaySound]] · [[FreeSound]] · [[sound]]

## MicRequest {#ref-micrequest}

{{signatures MicRequest}}

Asks for the microphone through the consent bar of the desktop. The program waits for the player's answer, and it gets True when the microphone is on.

#### Parameters
None.

#### Returns
A `Boolean`: True when the microphone is on. False when there is no microphone, when the player denied it, or when the player turned it off earlier in this run.

#### Errors
None.

#### Remarks
- The consent bar shows the question. Allow turns the microphone on, and Deny or Escape refuses it. A microphone that was denied or turned off gives False for later requests in the same run, without another bar.
- The consent text says that sound stays on this device. The consent bar adds one extra line when the program also uses a network function, or a function that talks to the AuraGo server (for example files, database, documents, agent, services, channels), unless the program runs as a standalone export without a server; or [[Speak]], when the server's speech service makes the spoken text and not the browser's own voices. Programs that only use the local AI models do not get the line.
- The microphone can be turned on from the toolbar even after a denial in the same run.

#### Example
```basic
' Without a microphone the request is False
If MicRequest() Then
    Print "microphone on"
Else
    Print "no microphone"
End If
```
```output
no microphone
```

#### See also
[[MicOn]] · [[MicRecord]] · [[CamRequest]] · [[sound]]

## MicSamples {#ref-micsamples}

*Function*

```syntax
MicSamples(count)
```

Returns the most recent *count* microphone samples as a `Single()` array. The first sample has index 0 and the last one has index *count* − 1. Samples that were not recorded yet are 0. `MicSamples` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *count* — the number of samples, from 1 to 16000 (one second at 16 kHz), as an `Integer`.

#### Returns
A `Single()` array with *count* values from index 0.

#### Errors
Runtime error 5 (Illegal function call) when *count* is outside 1 to 16000.

#### Remarks
- The samples come from the same recent sound as [[MicStop]], and they are mono at 16 kHz.
- Without a microphone every sample is 0.

#### Example
```basic
' Without a microphone the samples are silence
Dim wave() As Single = MicSamples(160)
Print "samples: " & (UBound(wave) + 1)
Print "first: " & wave(0)
```
```output
samples: 160
first: 0
```

```basic runtime-error=5
' The count must be at least 1
Dim wave() As Single = MicSamples(0)
Print UBound(wave)
```

#### See also
[[MicRecord]] · [[MicUtterance]] · [[SoundSamples]] · [[sound]]

## MicStart {#ref-micstart}

{{signatures MicStart}}

Marks the start of a free recording. [[MicStop]] ends the recording and returns the sound from this mark to the time of the call.

#### Parameters
None.

#### Errors
None.

#### Remarks
- A free recording keeps at most the last 30 seconds. A longer recording starts 30 seconds before the call to [[MicStop]].
- Call `MicStart` again to move the mark.

#### Example
```basic
' Start a free recording, then stop it
MicStart
Dim take As Integer = MicStop()
Print "take: " & take
```
```output
take: 0
```

#### See also
[[MicStop]] · [[MicRecord]] · [[sound]]

## MicStop {#ref-micstop}

{{signatures MicStop}}

Returns the sound from the [[MicStart]] mark up to now as a clip, and ends the free recording. Returns 0 when there is no mark.

#### Parameters
None.

#### Returns
An `Integer`: the handle of the clip, or 0 when [[MicStart]] was not called.

#### Errors
None.

#### Remarks
- The clip is at most the last 30 seconds of sound.
- [[PlaySound]] plays the clip and [[FreeSound]] releases it.

#### Example
```basic
' MicStop without a mark gives 0
Dim take As Integer = MicStop()
Print "take: " & take
```
```output
take: 0
```

#### See also
[[MicStart]] · [[MicRecord]] · [[PlaySound]] · [[sound]]

## MicUtterance {#ref-micutterance}

{{signatures MicUtterance}}

Returns the next finished spoken phrase as a clip, or 0 when no phrase is waiting. It never waits, so call it in each pass of a loop.

#### Parameters
None.

#### Returns
An `Integer`: the handle of the clip, or 0.

#### Errors
None.

#### Remarks
- A phrase starts when speech is heard and ends after about 0.6 seconds of quiet. A phrase longer than 15 seconds is cut into several clips.
- Up to four finished phrases wait for the program. When a fifth one finishes, the oldest waiting phrase is dropped.
- The phrase is a clip, so [[PlaySound]] and [[FreeSound]] work on it.

#### Example
```basic
' Without a microphone no phrase is ready
Dim phrase As Integer = MicUtterance()
Print "phrase: " & phrase
```
```output
phrase: 0
```

#### See also
[[MicRecord]] · [[MicStart]] · [[PlaySound]] · [[sound]]

## Mid {#ref-mid}

{{signatures Mid}}

Returns the part of *s* that starts at position *start*, optionally *length* characters long. `Mid$` is an alias of
`Mid` and does the same work.

#### Parameters
- *s* — the string to cut.
- *start* — the position of the first character to return, counted from 1. Position 1 is the first character.
- *length* — the number of characters to return, as an `Integer`. Leave it out to get all characters from *start* to the
  end of *s*.

#### Returns
A `String`. It is empty when *start* is past the end of *s*, or when *length* is 0.

#### Errors
- Runtime error 5 (Illegal function call) when *start* is less than 1, or when *length* is negative.

#### Remarks
- Positions and lengths count UTF-16 code units, the same units that [[Len]] counts. A character outside the Basic
  Multilingual Plane takes two units.
- When *start* plus *length* goes past the end of *s*, the result stops at the end. That is not an error.
- In the default dialect, `Mid` is a function. It cannot be the target of an assignment, so `Mid(s, 2, 1) = "x"` is not
  valid. Build a new string from [[Left]], `Mid` and `&` instead.
- In QB mode, `MID$(s$, start[, length]) = text` at the start of a statement overwrites characters of `s$` in place.
  It never changes the length of `s$`. It writes at most *length* characters and stops at the end of `s$`. A *start*
  past the end raises runtime error [[rt5]].
- [[strings]] describes the string functions together, and [[Right]] gives the characters at the end of a string.

#### Example
```basic
' Mid takes a part of a string; the length is optional
Dim word As String = "WasBas"
Print "[" & Mid(word, 1, 3) & "]"
Print "[" & Mid(word, 4) & "]"
Print "[" & Mid(word, 10) & "]"
```
```output
[Was]
[Bas]
[]
```

```basic runtime-error=5
' A start position of 0 is below the first position
Dim text As String = "abc"
Dim start As Integer = 0
Print Mid(text, start)
```

```basic
'$DIALECT: QB
' In QB mode, MID$ at the start of a statement overwrites characters in place
s$ = "abcdef"
MID$(s$, 2) = "XY"
PRINT s$
MID$(s$, 5) = "LONGER"
PRINT s$
```
```output
aXYdef
aXYdLO
```

#### See also
[[Right]] · [[Left]] · [[InStr]] · [[Len]] · [[strings]]

## MidiMessage {#ref-midimessage}

{{signatures MidiMessage}}

Sends a MIDI channel message to the internal synthesizer.

#### Parameters
- *status* — channel status byte from 128 to 239.
- *data1* — first data byte from 0 to 127.
- *data2* — second data byte from 0 to 127. Defaults to 0.

#### Returns
None.

#### Errors
Runtime error [[rt5]] for an argument outside its range.

#### Remarks
The low four status bits select channels 1 to 16. The synth handles notes, velocity, program families, pitch bend, volume, pan, expression, sustain and reset controls. Channel 10 plays drums. No MIDI device is required.

#### Example
```basic no-run
MidiMessage &HC0, 4
MidiMessage &H90, 60, 100
Sleep 300
MidiMessage &H80, 60, 0
```

#### See also
[[LoadMidi]] · [[SynthNote]] · [[sound]]

## Millisecs {#ref-millisecs}

{{signatures Millisecs}}

Returns the number of milliseconds since the program started.

#### Parameters
None. Write it with empty parentheses, as `Millisecs()`.

#### Returns
An `Integer`, the milliseconds since the start of the program.

#### Errors
None.

#### Remarks
- Subtract two readings to measure a time: `Millisecs() - start` is the time that passed since `start` was read.
- The value is an `Integer`, so it wraps around after about 24.9 days, which is 2 to the power 31 milliseconds.
- [[Timer]] gives the time of day in seconds, and [[DeltaTime]] gives the length of the last frame. Use `Millisecs` for
  elapsed time within one run.

#### Example
```basic
' The clock is never negative, and each reading is in milliseconds
Dim start As Integer = Millisecs()
Print "clock is not negative: " & (start >= 0)
Print "reading is an Integer: " & (Millisecs() >= start)
```
```output
clock is not negative: True
reading is an Integer: True
```

#### See also
[[Timer]] · [[DeltaTime]] · [[Flip]] · [[time]]

## Min {#ref-min}

{{signatures Min}}

Returns the smaller of two numbers.

#### Parameters
- *a*, *b* — the two numbers to compare. They must be numbers: `Integer`, `Long`, `Single` or `Double`. `Min` is
  overloaded for each of these types, so both arguments should have the same type. For different types, convert one of
  them first, for example with `CDbl`.

#### Returns
The smaller of *a* and *b*, with the type of the overload that the call uses.

#### Errors
None at run time. A call with a `String` or a `Boolean` argument is a compile error WB2011, because no overload of `Min`
accepts it.

#### Remarks
- `Min` and [[Max]] are the usual pair for a range check. The example in [[Max]] keeps a value between two limits.
- `Min` compares the values and does not change them.

#### Example
```basic
' Min picks the smaller price of two shops
Dim shopA As Double = 4.5
Dim shopB As Double = 3.75
Print "cheapest: " & Min(shopA, shopB)
Print "fewer items: " & Min(12, 9)
```
```output
cheapest: 3.75
fewer items: 9
```

#### See also
[[Max]] · [[Abs]] · [[math]]

## Mod {#ref-mod}

*Operator*

```syntax
dividend Mod divisor
```

Gives the remainder that is left when *dividend* is divided by *divisor*. It is the partner of the integer division `\`.

#### Parameters
- *dividend* — the number that is divided, a numeric value.
- *divisor* — the number that divides, a numeric value. It must not be 0.

#### Returns
A number. It is an `Integer` when both operands are `Integer`. In every other case both operands are converted to `Long`
first, and the result is a `Long`.

#### Errors
- Runtime error 11 (Division by zero) when *divisor* is 0. This is the same for `Integer` and `Long` operands.

#### Remarks
- The division truncates toward zero, and the remainder takes the sign of the *dividend*: `-17 Mod 5` is -2, and
  `17 Mod -5` is 2.
- For every pair of whole numbers, `a \ b * b + a Mod b` gives `a` again.
- Parentheses make the order plain, as in `(a + b) Mod 10`.
- `Mod` can be overloaded for a class or a `TYPE` with an `Operator Mod` member. See [[Operator]].
- [[operators]] lists the precedence of all operators.

#### Example
```basic
' Mod gives the remainder; its sign follows the first operand
Print "17 Mod 5 = " & (17 Mod 5)
Print "-17 Mod 5 = " & (-17 Mod 5)
Print "17 Mod -5 = " & (17 Mod -5)
Print "17 \ 5 = " & (17 \ 5)
```
```output
17 Mod 5 = 2
-17 Mod 5 = -2
17 Mod -5 = 2
17 \ 5 = 3
```

```basic runtime-error=11
' A zero divisor is a division by zero, also for Long numbers
Dim a As Long = 7
Dim b As Long = 0
Print a Mod b
```

#### See also
[[Operator]] · [[Fix]] · [[Int]] · [[operators]] · [[WB2102]]

## ModOrder {#ref-modorder}

{{signatures ModOrder}}

Returns the current order list index or -1 when stopped.

#### Parameters
- *snd* — sound handle to inspect.

#### Returns
A zero-based `Integer`, or -1 without an active MOD.

#### Errors
None.

#### Remarks
An order identifies a position in the song. Several positions can refer to the same pattern.

#### Example
```basic no-run
Dim song As Integer = LoadMod("assets/copper-bars.mod")
PlaySound song
Sleep 500
Print ModOrder(song)
```

#### See also
[[ModRow]] · [[LoadMod]] · [[sound]]

## ModRow {#ref-modrow}

{{signatures ModRow}}

Returns the current tracker row or -1 when stopped.

#### Parameters
- *snd* — sound handle to inspect.

#### Returns
A zero-based `Integer`, or -1 without an active MOD.

#### Errors
None.

#### Remarks
Read the newest voice. A pattern can jump or loop, so check both its order and its row to detect a transition.

#### Example
```basic no-run
Dim song As Integer = LoadMod("assets/copper-bars.mod")
PlaySound song
Sleep 500
Print ModRow(song)
```

#### See also
[[ModOrder]] · [[LoadMod]] · [[sound]]

## MouseDown {#ref-mousedown}

{{signatures MouseDown}}

Returns `True` while a mouse button is held down.

#### Parameters
- *button* — the button to test: 1 for the left button, 2 for the right button and 3 for the middle button. A number
  outside 1 to 3 gives `False`.

#### Returns
A `Boolean`: `True` while the button is down, and `False` when it is up.

#### Errors
None.

#### Remarks
- `MouseDown` reports the state now. To react to each press once, use [[MouseHit]].
- In a run without a pointer, such as the handbook's checks, every button is up, so `MouseDown` gives `False`.
- The mouse and the keyboard are described in [[input-devices]], with [[KeyDown]] for the keys.

#### Example
```basic
' A headless run has no pointer, so no button is held
If MouseDown(1) Then
    Print "left button down"
Else
    Print "left button up"
End If
```
```output
left button up
```

#### See also
[[MouseHit]] · [[MouseX]] · [[MouseY]] · [[MouseZ]] · [[input-devices]]

## MouseHit {#ref-mousehit}

{{signatures MouseHit}}

Returns `True` once for each press of a mouse button, since the last `MouseHit` for that button.

#### Parameters
- *button* — the button to test: 1 for the left, 2 for the right and 3 for the middle button. A number outside 1 to 3 gives
  `False`.

#### Returns
A `Boolean`: `True` when the button was pressed since the last call for it, and `False` otherwise.

#### Errors
None.

#### Remarks
- Each button has its own flag. A call for the left button clears only the left button's flag, so the right button's press
  is still reported by the next call for it.
- A press that happens between two calls is reported by the next call, and only by that call.
- Use `MouseHit` in a game loop for one-off actions such as firing, and [[MouseDown]] for an action that lasts while the
  button is held.
- In a run without a pointer, `MouseHit` always gives `False`.

#### Example
```basic
' No press happens in a headless run, so MouseHit stays False
Print "press seen: " & MouseHit(1)
```
```output
press seen: False
```

#### See also
[[MouseDown]] · [[MouseX]] · [[KeyHit]] · [[input-devices]]

## MouseX {#ref-mousex}

{{signatures MouseX}}

Returns the x position of the mouse pointer, in screen pixels.

#### Parameters
None. Write it with empty parentheses, as `MouseX()`.

#### Returns
An `Integer`: the distance of the pointer from the left edge of the screen, in pixels.

#### Errors
None.

#### Remarks
- The position uses the same pixels as the drawing commands, such as [[PSet]] and [[Circle]], so a value from `MouseX()`
  can be passed to them as it is.
- In a run without a pointer, such as the handbook's checks, `MouseX()` is 0.
- [[MouseY]] gives the y position. The two are read together to find where the pointer is.

#### Example
```basic
' The pointer position in a run without a pointer
Print "pointer x: " & MouseX()
Print "pointer y: " & MouseY()
```
```output
pointer x: 0
pointer y: 0
```

#### See also
[[MouseY]] · [[MouseDown]] · [[MouseHit]] · [[MouseZ]] · [[input-devices]]

## MouseY {#ref-mousey}

{{signatures MouseY}}

Returns the y position of the mouse pointer, in screen pixels.

#### Parameters
None. Write it with empty parentheses, as `MouseY()`.

#### Returns
An `Integer`: the distance of the pointer from the top edge of the screen, in pixels.

#### Errors
None.

#### Remarks
- The position uses the same pixels as the drawing commands, as described for [[MouseX]].
- In a run without a pointer, such as the handbook's checks, `MouseY()` is 0.

#### Example
```basic
' A position is one x and one y value, both in pixels
Dim px As Integer = MouseX()
Dim py As Integer = MouseY()
Print "pointer at " & px & ", " & py
```
```output
pointer at 0, 0
```

#### See also
[[MouseX]] · [[MouseZ]] · [[MouseDown]] · [[input-devices]]

## MouseZ {#ref-mousez}

{{signatures MouseZ}}

Returns the total of the mouse wheel steps. Each step down adds 1, and each step up subtracts 1.

#### Parameters
None. Write it with empty parentheses, as `MouseZ()`.

#### Returns
An `Integer`: the running total of the wheel steps since the start of the program.

#### Errors
None.

#### Remarks
- `MouseZ` is a running total, not the change since the last call. A program that wants the change keeps the last value and
  subtracts it from the new one.
- A wheel movement is counted in steps, one for each wheel event, and the direction gives the sign.
- In a run without a wheel, such as the handbook's checks, the value stays at 0.

#### Example
```basic
' Keep the last reading to get the change since the last frame
Dim last As Integer = 0
Dim now As Integer = MouseZ()
Print "wheel steps since last reading: " & (now - last)
```
```output
wheel steps since last reading: 0
```

#### See also
[[MouseX]] · [[MouseY]] · [[MouseDown]] · [[input-devices]]

## MoveEntity {#ref-moveentity}

{{signatures MoveEntity}}

Moves an entity along its own axes. A turned entity moves in the direction it faces.

#### Parameters
- *entity* — the handle of an entity.
- *x*, *y*, *z* — the distances in metres along the entity's own X, Y and Z axes, `Double` values. A negative *z*
  moves forward, since every entity faces -Z.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The entity's scale does not change the distance.
- [[TranslateEntity]] moves along the parent's axes instead, whatever way the entity is turned.
- A dynamic or static body jumps to the new place and wakes up. A kinematic body follows at the next [[PhysicsStep]].
- The interpreter and the Node model mode compute the move exactly as the browser does.

#### Example
```basic
' Turned to a yaw of 90 degrees, moving along -Z goes along -X in the world
Dim tank As Integer = CreatePivot()
RotateEntity tank, 0, 90, 0
MoveEntity tank, 0, 2, -5
Print "x " & CLng(EntityX(tank)) & ", y " & CLng(EntityY(tank)) & ", z " & CLng(EntityZ(tank))
```
```output
x -5, y 2, z 0
```

#### See also
[[TranslateEntity]] · [[PositionEntity]] · [[Entity.Forward]] · [[3d-scenes]]

## MoveParticleZone {#ref-moveparticlezone}

*Sub*

```syntax
MoveParticleZone *z*, *x*, *y*
```

Moves a zone of the 2D particle engine. `MoveParticleZone` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *z* — the handle of a live zone.
- *x*, *y* — the new place, as `Double` values: the top left corner of a wind or a wall, or the centre of an attractor. A ground takes only *y*, its new height, and ignores *x*.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *z* is not a live zone. The error reports the line of the call.

#### Remarks
- The move applies from the next [[UpdateParticles]]. The particles do not move with the zone.
- Moving an attractor in every frame makes a swarm follow a point, such as the mouse.
- A wind made without a rectangle blows everywhere, so moving it changes nothing.

#### Example
```basic
' The ground starts far below and is moved up into the path of the drops
Dim drops As Integer = CreateParticles(40)
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide drops, "die"
Dim floor As Integer = ParticleGround(500)
ParticleBurst drops, 40
UpdateParticles 0.03125
UpdateParticles 0.03125
Print "ground at 500: " & ParticleCount(drops)
MoveParticleZone floor, 0, 10
UpdateParticles 0.03125
UpdateParticles 0.03125
Print "ground at 10: " & ParticleCount(drops)
```
```output
ground at 500: 40
ground at 10: 0
```

#### See also
[[ParticleGround]] · [[ParticleWall]] · [[ParticleWind]] · [[ParticleAttractor]] · [[ParticleZoneForce]] · [[particles]]

## MyBase {#ref-mybase}

*Keyword*

```syntax
MyBase.New([arguments])
MyBase.name([arguments])
```

Refers to the base class of the class in which it is written. `MyBase.New` runs the constructor of the base class, and
`MyBase.name` calls the version of a method or property in the base class.

#### Parameters
- *arguments* — the arguments of the base constructor or method, as in an ordinary call.

#### Errors
- Compile error WB2210 when `MyBase.New` is not the first statement of a constructor.
- Compile error WB2211 when the base class has no constructor without parameters, and the constructor of the derived
  class does not call `MyBase.New` first.
- Compile error WB2221 when `MyBase.name` names a `MustOverride` member, which has no body to call.

#### Remarks
- Use `MyBase.New` to pass the arguments that the base constructor needs, as in `MyBase.New(n)`. It must come before any
  other statement of the constructor.
- `MyBase.name` runs the base version of an `Overridable` method that the derived class replaces with `Overrides`. It
  is how a replaced method can still use the original result.
- [[inheritance]] describes classes that inherit from other classes, and [[Me]] names the current object.

#### Example
```basic
' The derived class calls the base constructor and the base method
Class Animal
    Public Name As String
    Sub New(n As String)
        Name = n
    End Sub
    Overridable Function Noise() As String
        Return "..."
    End Function
End Class
Class Dog
    Inherits Animal
    Sub New(n As String)
        MyBase.New(n)
    End Sub
    Overrides Function Noise() As String
        Return "woof, and " & MyBase.Noise()
    End Function
End Class
Dim pet As New Dog("Rex")
Print pet.Name & " says " & pet.Noise()
```
```output
Rex says woof, and ...
```

#### See also
[[Me]] · [[classes]] · [[inheritance]] · [[WB2210]] · [[WB2211]]
