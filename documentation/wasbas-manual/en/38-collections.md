---
id: collections
title: Collections
summary: Store groups of values in List, Map, Set, Queue and Stack, walk them with For Each, sort them, and use the Vec2 and Vec3 types.
---

Most programs keep groups of values: the scores of a game, the rooms of a map, the names of the players who joined, the jobs waiting for a printer. A *collection* holds such a group and gives you operations on it. WasBas ships five collections in its prelude, which are ordinary generic classes written in WasBas itself: `List(Of T)` for items in a row, `Map(Of K, V)` for values that you look up by a key, `Set(Of T)` for items that appear only once, `Queue(Of T)` for first in, first out work, and `Stack(Of T)` for last in, first out work. The prelude also has two small value types, `Vec2` and `Vec3`, for points and directions.

You use every collection without writing an import. The examples of this chapter declare collections with `Dim … As New`, as chapter [[classes]] describes for any class. The collections are generic, so chapter [[generics]] explains the `(Of T)` in their names. Each collection keeps its items in the order in which you added them, so a program that walks a collection gets the same order every time.

## Why collections

Suppose a program needs the scores of five players. Without a collection, you need five variables and five statements that do the same thing to each. A `List` keeps the scores in one object, and a loop works on all of them:

```basic title="Five scores in one list"
Dim scores As New List(Of Integer)
Dim player As Integer
For player = 1 To 5
    scores.Add(player * 10)
Next
Print "players " & scores.Count & ", last score " & scores(4)
```
```output
players 5, last score 50
```

`scores.Add` puts a value at the end of the list, and `scores.Count` tells you how many values the list holds. `scores(4)` reads the item at index 4, and indexes start at 0, as in an array. The sections below describe each collection, its members, and what it costs.

## Lists

A `List(Of T)` holds any number of items of type `T`. Its items have positions, starting at 0, and the list grows as you add items. The members of `List(Of T)` are:

| Member | What it does |
|---|---|
| [[List.Add]](item) | adds item at the end |
| [[List.Insert]](index, item) | puts item at index and moves the later items one place up; index may be the Count, which adds at the end |
| [[List.Item]](index) | reads or writes the item at index; `list(index)` is the same as `list.Item(index)` |
| [[List.Count]] | the number of items |
| [[List.RemoveAt]](index) | removes the item at index |
| [[List.Remove]](item) | removes the first item equal to item and returns True, or returns False when no item is equal |
| [[List.RemoveAll]](match) | calls the test match on every item in order, removes each item for which it is True, and returns how many it removed |
| [[List.Contains]](item) | True when an item is equal to item |
| [[List.IndexOf]](item) | the index of the first item equal to item, or -1 |
| [[List.Sort]](compare) | sorts the items with a comparison function, described below |
| [[List.ToArray]] | a new array with the items, starting at index 0 |
| [[List.Clear]] | removes every item |

The next program uses most of them. Each line of output shows what one member did:

```basic title="Adding, inserting, searching and removing"
Dim scores As New List(Of Integer)
scores.Add(70)
scores.Add(85)
scores.Add(90)
scores.Insert(0, 60)
Print "count " & scores.Count & ", first " & scores(0) & ", last " & scores(scores.Count - 1)
Dim total As Integer
For Each score As Integer In scores
    total += score
Next
Print "total " & total
Print "contains 85: " & scores.Contains(85)
Print "index of 90: " & scores.IndexOf(90)
scores.RemoveAt(1)
Print "after RemoveAt(1): " & scores(1)
Print "removed 70: " & scores.Remove(70)
Print "items " & scores.Count
```
```output
count 4, first 60, last 90
total 305
contains 85: True
index of 90: 3
after RemoveAt(1): 85
removed 70: False
items 3
```

`Insert(0, 60)` puts 60 in front of the other items. The list then holds 60, 70, 85 and 90. `RemoveAt(1)` removes the item at index 1, which is 70, so the item at index 1 is now 85. `Remove(70)` looks for 70 among the remaining items, does not find it, and returns False.

Copying the items into an array takes one call, and `Clear` empties the list. The copy is independent of the list afterwards:

```basic title="Copying to an array and clearing a list"
Dim letters As New List(Of String)
letters.Add("a")
letters.Add("b")
letters.Add("c")
Dim copy() As String = letters.ToArray()
Print "array holds " & (UBound(copy) + 1) & " items, first " & copy(0)
letters.Clear()
Print "list now has " & letters.Count & " items"
Print "copy upper bound " & UBound(copy)
```
```output
array holds 3 items, first a
list now has 0 items
copy upper bound 2
```

`ToArray` returns an array whose first index is 0, so the upper bound of a three-item array is 2. The `Clear` call does not change `copy`.

### Sorting a list

`Sort` takes a *comparison function*. The function receives two items, `p` and `q`, and returns an Integer:

- a negative number when `p` comes before `q`;
- 0 when the two items are equal;
- a positive number when `p` comes after `q`.

Sorting in ascending order returns `p - q`, and sorting in descending order returns `q - p`. The lambda passed to `Sort` takes its parameter types from `Sort`, so the parameters need no `As`. The next program sorts both ways and then removes the young ages with `RemoveAll`:

```basic title="Sorting and filtering with a comparison"
Dim ages As New List(Of Integer)
For Each age As Integer In {34, 12, 58, 7, 23}
    ages.Add(age)
Next
ages.Sort(Function(p, q) p - q)
Print "ascending: " & ages(0) & " " & ages(1) & " " & ages(2) & " " & ages(3) & " " & ages(4)
ages.Sort(Function(p, q) q - p)
Print "descending: " & ages(0) & " " & ages(1) & " " & ages(2) & " " & ages(3) & " " & ages(4)
Dim removed As Integer = ages.RemoveAll(Function(a) a < 18)
Print "removed " & removed & ", left " & ages.Count
```
```output
ascending: 7 12 23 34 58
descending: 58 34 23 12 7
removed 2, left 3
```

`RemoveAll` calls its test once for each item, in order, and keeps the items for which the test is False. It returns the number of items that it removed.

Strings have no subtraction, so a comparison of two strings needs a longer function. Write it on several lines and store it in a variable of the function type first, then pass the variable to `Sort`:

```basic title="Sorting words with a multi-line comparison"
Dim words As New List(Of String)
words.Add("pear")
words.Add("fig")
words.Add("apple")
Dim byText As Function(String, String) As Integer = Function(p As String, q As String) As Integer
    If p < q Then Return -1
    If p > q Then Return 1
    Return 0
End Function
words.Sort(byText)
Print "sorted: " & words(0) & ", " & words(1) & ", " & words(2)
```
```output
sorted: apple, fig, pear
```

`Sort` is *stable*: items that compare as equal keep the order they had before the sort. The next program has two items with the key 1 and two with the key 2, and it prints them in the order that the sort leaves them:

```basic title="Sorting keeps equal items in their order"
Class Note
    Public Key As Integer
    Public Tag As String
    Sub New(k As Integer, t As String)
        Key = k
        Tag = t
    End Sub
End Class

Dim notes As New List(Of Note)
notes.Add(New Note(2, "a"))
notes.Add(New Note(1, "b"))
notes.Add(New Note(2, "c"))
notes.Add(New Note(1, "d"))
notes.Sort(Function(p, q) p.Key - q.Key)
For Each item As Note In notes
    Print item.Key & item.Tag
Next
```
```output
1b
1d
2a
2c
```

The two items with key 1 come out as `b` then `d`, the order in which they were added. The same holds for the two with key 2.

## Maps

A `Map(Of K, V)` stores a value for each key. A key is of type `K`, and a value is of type `V`. You write a value with `map(key) = value`, and you read it with `map(key)`. A map keeps each key once: writing a value for a key that is already there replaces the old value, and it does not add a second entry.

| Member | What it does |
|---|---|
| [[Map.Item]](key) | reads or writes the value of key; reading a key that is not in the map is runtime error 9 |
| [[Map.Count]] | the number of entries |
| [[Map.ContainsKey]](key) | True when key has a value |
| [[Map.GetOrDefault]](key, fallback) | the value of key, or fallback when key is not in the map |
| [[Map.Remove]](key) | removes the entry of key and returns True, or returns False when key is not in the map |
| [[Map.Keys]] | a new list with the keys, in insertion order |
| [[Map.Values]] | a new list with the values, in the same order as the keys |
| [[Map.Clear]] | removes every entry |

The next program stores stock counts by name and reads them back:

```basic title="Looking up values by key"
Dim stock As New Map(Of String, Integer)
stock("apple") = 12
stock("pear") = 5
stock("apple") = 9
Print "apples: " & stock("apple")
Print "plums: " & stock.GetOrDefault("plum", 0)
Print "has pear: " & stock.ContainsKey("pear")
Print "removed pear: " & stock.Remove("pear")
Print "removed pear again: " & stock.Remove("pear")
stock("pear") = 7
Dim names As List(Of String) = stock.Keys()
For Each name As String In names
    Print name & " = " & stock(name)
Next
Print "entries: " & stock.Count
Dim amounts As List(Of Integer) = stock.Values()
Print "amounts: " & amounts(0) & " " & amounts(1)
stock.Clear()
Print "after Clear: " & stock.Count
```
```output
apples: 9
plums: 0
has pear: True
removed pear: True
removed pear again: False
apple = 9
pear = 7
entries: 2
amounts: 9 7
after Clear: 0
```

The second write to `"apple"` replaced 12 with 9 and kept the entry where it was. `Remove` deleted `"pear"`, so the later write `stock("pear") = 7` added it again. A key that is added again goes to the end of the insertion order, after every key that was still there.

Reading a key that is not in the map is an error, and it is not the same as `GetOrDefault`. `stock("plum")` stops the program with runtime error 9, and `GetOrDefault` returns the fallback. Use `ContainsKey` first when a missing key is a normal case.

> [!TIP]
> Put a value in a map with `map(key) = value`, and change it with `map(key) += 1`. Both forms work on a `Map(Of String, Integer)`, as the counter in the exercises shows.

## Sets

A `Set(Of T)` holds each item once. Adding an item that is already in the set does nothing, and the operation tells you so: `Add` returns True when it added the item and False when the item was already there.

| Member | What it does |
|---|---|
| [[Set.Add]](item) | adds item; returns True when the item was new |
| [[Set.Contains]](item) | True when item is in the set |
| [[Set.Remove]](item) | removes item; returns True when it was there |
| [[Set.Count]] | the number of items |
| [[Set.ToList]] | a new list with the items, in insertion order |
| [[Set.Clear]] | removes every item |

The next program records the towns that a traveller visits, and it reports each visit as new or repeated:

```basic title="Sets keep one copy of each item"
Dim visited As New Set(Of String)
Dim trail As String
For Each town As String In {"Oslo", "Rome", "Oslo", "Lima", "Rome"}
    If visited.Add(town) Then
        trail &= " new:" & town
    Else
        trail &= " again:" & town
    End If
Next
Print "trail" & trail
Print "towns: " & visited.Count
Print "Lima seen: " & visited.Contains("Lima")
Print "removed Rome: " & visited.Remove("Rome")
Dim names As List(Of String) = visited.ToList()
Print "left: " & names(0) & " " & names(1)
visited.Clear()
Print "after Clear: " & visited.Count
```
```output
trail new:Oslo new:Rome again:Oslo new:Lima again:Rome
towns: 3
Lima seen: True
removed Rome: True
left: Oslo Lima
after Clear: 0
```

`If visited.Add(town)` tests the result of `Add` directly, so the program needs no separate `Contains` call. Use the form that reads best in your program.

## Queues and stacks

A `Queue(Of T)` serves its items in the order in which they came in: the first item added is the first item removed. A `Stack(Of T)` removes the item that it added last. Both are small, and both have the same kinds of members.

| Member | Queue | Stack |
|---|---|---|
| add an item | [[Queue.Enqueue]](item) puts item at the back | [[Stack.Push]](item) puts item on the top |
| take an item | [[Queue.Dequeue]] removes and returns the front item | [[Stack.Pop]] removes and returns the top item |
| look at the next item | [[Queue.Peek]] returns the front item without removing it | [[Stack.Peek]] returns the top item without removing it |
| size | [[Queue.Count]] | [[Stack.Count]] |
| empty | [[Queue.Clear]] | [[Stack.Clear]] |

Taking an item from an empty queue or stack is runtime error 5 (Illegal function call), and the next section shows it. The program below uses both collections:

```basic title="First in, first out and last in, first out"
Dim waiting As New Queue(Of String)
waiting.Enqueue("ann")
waiting.Enqueue("ben")
waiting.Enqueue("cy")
Print "next: " & waiting.Peek() & ", waiting: " & waiting.Count
Print "served: " & waiting.Dequeue()
Print "served: " & waiting.Dequeue()
waiting.Clear()
Print "left after Clear: " & waiting.Count
Dim plates As New Stack(Of Integer)
plates.Push(1)
plates.Push(2)
plates.Push(3)
Print "top: " & plates.Peek()
Print "took: " & plates.Pop()
Print "took: " & plates.Pop()
Print "left: " & plates.Count
plates.Clear()
Print "left after Clear: " & plates.Count
```
```output
next: ann, waiting: 3
served: ann
served: ben
left after Clear: 0
top: 3
took: 3
took: 2
left: 1
left after Clear: 0
```

`Peek` looks at the item that the next `Dequeue` or `Pop` would take, and it leaves the item in place.

> [!QBASIC]
> QBasic has no queues and no stacks in its language. Programs there keep an array and an index of their own, which WasBas allows too (chapter [[arrays]]). The prelude classes do that work for you, and they check for an empty collection.

## Walking through a collection

`For Each` runs its body once for each item of a collection, in order. A `List` is walked directly:

```basic title="For Each over a list"
Dim crew As New List(Of String)
crew.Add("Ada")
crew.Add("Grace")
For Each who As String In crew
    Print who & " has " & Len(who) & " letters"
Next
```
```output
Ada has 3 letters
Grace has 5 letters
```

`Map` and `Set` cannot be walked directly. A `Map` gives its keys with [[Map.Keys]] and its values with [[Map.Values]], and a `Set` gives its items with [[Set.ToList]]. Each of those is a `List`, so `For Each` works on it. A `Queue` and a `Stack` have no `For Each` form either, because they hide their storage. Take items out of them with `Dequeue` or `Pop` instead.

The walk and the body must agree on the type of the variable. `For Each who As String In crew` declares the variable as a `String`, and an item of another type is converted to it or is a compile error, as chapter [[loops]] explains for every `For Each`.

## Producing values with an iterator

An `Iterator Function` returns `IEnumerable(Of T)`. A `For Each` loop starts the body and receives one value at each
`Yield`. An early `Exit For` stops the producer before it can compute the next item and closes active `Using` blocks.
In this example the producer reaches two of its hundred possible values.

```basic title="Produce only what the loop needs"
Iterator Function CountUp(limit As Integer) As IEnumerable(Of Integer)
    For i As Integer = 1 To limit
        Yield i
    Next i
End Function
Dim numbers As IEnumerable(Of Integer) = CountUp(100)
For Each item As Integer In numbers
    Print item
    If item = 2 Then Exit For
Next
```

## Equality and hashing

Some members compare items, and some look keys up. `Contains`, `IndexOf` and `Remove` on a list compare items for equality, and `Map` and `Set` compare keys in the same way. A `Map` or a `Set` also *hashes* its keys, which means it computes a number from each key to find the place where the key is stored. The rules are as follows.

| Kind of value | Two values are equal when |
|---|---|
| `Integer`, `Long`, `Single`, `Double`, `Boolean`, `String` | they hold the same value; the value 0 and the value -0 of a `Double` are equal |
| enum | they name the same member |
| class object, array, function value | they are the same object, as with `Is` |
| `TYPE` value, such as `Vec2` | their fields are equal, or the type's own `Operator =` says so |

A key of a `Map` and an item of a `Set` must be hashable. The hashable types are `Integer`, `Long`, `Single`, `Double`, `Boolean`, `String` and enums. A class, a `TYPE` such as `Vec2`, an array or a function value is not hashable, and the compiler reports the mistake as [[WB2301]], as the common mistakes section shows.

The next program uses a `Double` key with two values that are equal. The result of `zero * 0` is -0, and it is the same key as 0:

```basic title="Double keys: 0 and -0 are one key"
Dim byValue As New Map(Of Double, String)
Dim zero As Double = -1
zero = zero * 0
byValue(0.5) = "half"
byValue(zero) = "zero"
Print "keys: " & byValue.Count & ", value at 0: " & byValue(0)
```
```output
keys: 2, value at 0: zero
```

The second write did not add a key. It replaced nothing, because 0.5 is a different key, so it added the key -0 that is equal to 0. Reading `byValue(0)` finds that entry. Floating-point values are compared exactly, so the sum 0.1 + 0.2 is not the same key as 0.3.

## Costs

The costs below describe how the work grows with the number of items *n*. They come from the way the prelude classes store their items. Costs are a guide for choosing a collection, and they are not measurements of the browser.

| Operation | Cost | Why |
|---|---|---|
| `List.Add`, `Stack.Push`, `Queue.Enqueue` | constant on average | the storage grows by about doubling, so the copying happens rarely |
| `List.Item`, `List.Count`, `Map.Count`, `Set.Count` | constant | the position or the count is stored |
| `List.Insert`, `List.RemoveAt` | proportional to *n* | the later items each move one place |
| `List.Contains`, `List.IndexOf`, `List.Remove` | proportional to *n* | the items are compared one by one from the start |
| `List.RemoveAll` | proportional to *n* | one pass over the items |
| `List.Sort` | proportional to *n* × log *n* | a stable merge sort that uses a second array of the same size |
| `Map` and `Set` reads, writes, `Add`, `Contains`, `Remove` | constant on average | the hash picks a short chain of entries; a `String` key takes time in proportion to its length |
| `Map.Keys`, `Map.Values`, `Set.ToList`, `List.ToArray` | proportional to *n* | each builds a new collection |
| `Queue.Dequeue`, `Queue.Peek`, `Stack.Pop`, `Stack.Peek` | constant | the front or the top is stored at a known place |

Two rules follow from the table. A `List` is fast at the end and slow in the middle, so a loop that calls `RemoveAt(0)` on a long list takes time in proportion to the square of its length. A `Queue` takes its items from the front in constant time. Asking for `Keys()` inside a loop that tests `Count` builds a new list in every pass, so compute the keys once before the loop.

## Choosing a collection

| You need | Use |
|---|---|
| items in an order, and access by position | `List(Of T)` |
| a value for each key, and lookup by key | `Map(Of K, V)` |
| to know whether an item is present, with each item once | `Set(Of T)` |
| items served in the order they came | `Queue(Of T)` |
| the most recent item first, and undo-like work | `Stack(Of T)` |

## Vec2 and Vec3

`Vec2` and `Vec3` are value types for points, directions and speeds in two or three dimensions. Each has the fields `X` and `Y`, and `Vec3` also has `Z`. A `Vec2` value is a `TYPE`, so an assignment copies it and a procedure that receives it gets its own copy. The reference entries [[Vec2]] and [[Vec3]] describe each member in full. This section shows the common ones.

| Member | What it does |
|---|---|
| [[Vec2.Length]] and [[Vec3.Length]] | the distance from the origin |
| [[Vec2.Normalized]] and [[Vec3.Normalized]] | a vector with the same direction and length 1; the zero vector stays zero |
| [[Vec2.Dot]] and [[Vec3.Dot]] | the dot product of two vectors, a `Double` |
| [[Vec3.Cross]] | the cross product of two `Vec3` values, a vector at right angles to both |

The operators work on the vectors as expected. `+` and `-` combine two vectors, `-` on one vector negates it, `*` and `/` scale a vector by a `Double`, and `=` and `<>` compare two vectors. Multiplication works in both orders, so `3 * a` and `a * 3` are the same. The next program uses the members and the operators:

```basic title="Vectors with members and operators"
Dim a As Vec2 = Vec2(3, 4)
Dim b As Vec2 = Vec2(1, -2)
Print "length " & a.Length()
Print "dot " & a.Dot(b)
Dim plus As Vec2 = a + b
Dim minus As Vec2 = a - b
Print "sum " & plus.X & "," & plus.Y & "; diff " & minus.X & "," & minus.Y
Dim doubled As Vec2 = a * 2
Dim halved As Vec2 = a / 2
Print "scaled " & doubled.X & "," & doubled.Y & "; half " & halved.X & "," & halved.Y
Dim negated As Vec2 = -a
Dim tripled As Vec2 = 3 * a
Print "negated " & negated.X & "," & negated.Y & "; tripled " & tripled.X & "," & tripled.Y
Print "same " & (a = Vec2(3, 4)) & ", differ " & (a <> b)
Dim up As Vec2 = Vec2(0, 5)
Dim unit As Vec2 = up.Normalized()
Print "unit " & unit.Y
```
```output
length 5
dot -5
sum 4,2; diff 2,6
scaled 6,8; half 1.5,2
negated -3,-4; tripled 9,12
same True, differ True
unit 1
```

The `Double` results print without a fraction when the fraction is 0, as `5` and `1` do above. A `Vec3` works in the same way, and `Cross` is the member that a `Vec2` does not have:

```basic title="The cross product of two Vec3 values"
Dim x As Vec3 = Vec3(1, 0, 0)
Dim y As Vec3 = Vec3(0, 1, 0)
Dim z As Vec3 = x.Cross(y)
Print "cross " & z.X & "," & z.Y & "," & z.Z
Print "dot of Vec3 " & z.Dot(Vec3(0, 0, 2))
```
```output
cross 0,0,1
dot of Vec3 2
```

A `Vec2` or a `Vec3` can be an item of a `List`, and `Contains` and `IndexOf` compare the vectors with their `=` operator:

```basic title="Vectors in a list"
Dim points As New List(Of Vec2)
points.Add(Vec2(1, 2))
points.Add(Vec2(3, 4))
Print "found (3, 4): " & points.Contains(Vec2(3, 4))
Print "index of (1, 2): " & points.IndexOf(Vec2(1, 2))
Dim moved As Vec2 = points(1) + Vec2(1, 1)
Print "moved: " & moved.X & "," & moved.Y
```
```output
found (3, 4): True
index of (1, 2): 0
moved: 4,5
```

A `Vec2` cannot be a key of a `Map` or an item of a `Set`, because a `TYPE` is not hashable. Use a `String` or an `Integer` key that stands for the point, such as `"3,4"` or the index of the point in a list.

## Common mistakes

### A key that is not in the map

Reading a missing key stops the program with runtime error 9, "Subscript out of range". The output before the error stays:

```basic runtime-error=9 title="Reading a key that is not in the map"
Dim ages As New Map(Of String, Integer)
ages("ann") = 31
Print "ann is " & ages("ann")
Print "bob is " & ages("bob")
Print "never"
```
```output
ann is 31
```

Check the key with `ContainsKey` first, or read it with `GetOrDefault` and a fallback value, as the map example above does with `"plum"`.

### An empty queue

Taking an item from an empty `Queue` or `Stack` stops the program with runtime error 5, "Illegal function call". Test `Count` before the take:

```basic runtime-error=5 title="Taking from an empty queue"
Dim jobs As New Queue(Of String)
jobs.Enqueue("wash")
Print "took " & jobs.Dequeue()
Print "took " & jobs.Dequeue()
Print "never"
```
```output
took wash
```

A loop that takes items until the collection is empty tests `Count > 0` at the top, as the `Do While` loop in the exercises does.

### For Each over a set

A `Set` has a `Count` but no way to read an item by its position, so `For Each` cannot walk it directly. The compiler reports [[WB2129]]:

```basic error=WB2129 title="Walking a set with For Each"
Dim tags As New Set(Of String)
tags.Add("red")
For Each tag As String In tags
    Print tag
Next
```

Walk `tags.ToList()` instead, which gives a `List` with the same items in insertion order.

### A class as a key

A class object is not hashable, so a `Map` or a `Set` of class objects is an error. The compiler reports [[WB2301]] at the declaration, because the error is inside the instance of the `Map` class for the key type:

```basic error=WB2301 title="A class as a Map key"
Class Cell
    Public Row As Integer
End Class

Dim seen As New Map(Of Cell, Boolean)
```

Use a `List(Of Cell)` when you need the objects themselves, and a key such as the row number, which is an `Integer`, when you need a lookup.

## Summary

- `List(Of T)` keeps items in a row, with positions starting at 0. Its members add, insert, remove, search, sort and copy the items.
- `Sort` takes a comparison function that returns a negative number, 0 or a positive number. The sort is stable.
- `Map(Of K, V)` stores one value for each key. Reading a missing key is runtime error 9, so test it with `ContainsKey` or read it with `GetOrDefault`.
- `Set(Of T)` keeps each item once. `Add` returns True when the item is new.
- `Queue(Of T)` serves items first in, first out. `Stack(Of T)` removes the item it added last. Taking from an empty one is runtime error 5.
- `For Each` walks a `List`, and the `Keys()`, `Values()` and `ToList()` results of the others.
- Map keys and set items must be numbers, Booleans, strings or enums. A class or a `TYPE` in that place is [[WB2301]].
- `Vec2` and `Vec3` are value types with `Length`, `Normalized`, `Dot`, `Cross` and the usual operators.

## Exercises

1. Create a `List(Of Integer)` with the values 5, 3, 8 and 1. Sort it in ascending order with a comparison function and print each item on its own line with `For Each`.
2. Count the distinct letters of the word "mississippi". Add each letter to a `Set(Of String)`, using `Mid` to take one letter at a time, and print the number of distinct letters and the first letter that was added.
3. Use a `Map(Of String, Integer)` to count how often each word of the list {"the", "cat", "and", "the", "hat"} occurs. Print the count of "the" and the count of "dog", which occurs 0 times.
4. Simulate a print queue. Enqueue the jobs "report", "letter" and "photo". Take the jobs one by one and print "printing" and the job's name. Print the number of jobs that are left at the end.
5. Push the words "one", "two" and "three" onto a `Stack(Of String)`. Pop them all and print the words on one line, in the order in which they are popped.
6. Write a function `Longest(points As List(Of Vec2)) As Double` that returns the greatest length of the vectors in the list. Print the result for the points (3, 4), (1, 1) and (0, 6).

## Solutions

### Exercise 1

The comparison `p - q` sorts the numbers in ascending order:

```basic title="Solution 1: sorting five numbers"
Dim nums As New List(Of Integer)
nums.Add(5)
nums.Add(3)
nums.Add(8)
nums.Add(1)
nums.Sort(Function(p, q) p - q)
For Each n As Integer In nums
    Print n
Next
```
```output
 1
 3
 5
 8
```

### Exercise 2

The set keeps the letters once, in the order in which they were first added:

```basic title="Solution 2: distinct letters"
Dim word As String = "mississippi"
Dim letters As New Set(Of String)
Dim first As String
Dim i As Integer
For i = 1 To Len(word)
    Dim ch As String = Mid(word, i, 1)
    If letters.Add(ch) And first = "" Then first = ch
Next
Print "distinct letters: " & letters.Count
Print "first letter: " & first
```
```output
distinct letters: 4
first letter: m
```

Note that `letters.Add(ch) And first = ""` calls `Add` in every pass. The `And` operator does not stop early, and `first` is set only once, in the first pass.

### Exercise 3

The map adds 1 to the count of each word. `GetOrDefault` gives 0 for a word that has not been counted yet:

```basic title="Solution 3: counting words"
Dim counts As New Map(Of String, Integer)
For Each word As String In {"the", "cat", "and", "the", "hat"}
    counts(word) = counts.GetOrDefault(word, 0) + 1
Next
Print "the: " & counts("the")
Print "dog: " & counts.GetOrDefault("dog", 0)
```
```output
the: 2
dog: 0
```

### Exercise 4

The queue serves its items in the order in which they were added, and `Count` shows how many are left:

```basic title="Solution 4: a print queue"
Dim printer As New Queue(Of String)
printer.Enqueue("report")
printer.Enqueue("letter")
printer.Enqueue("photo")
Do While printer.Count > 0
    Print "printing " & printer.Dequeue()
Loop
Print "jobs left: " & printer.Count
```
```output
printing report
printing letter
printing photo
jobs left: 0
```

### Exercise 5

The stack gives the words back in the reverse order of the pushes:

```basic title="Solution 5: a stack of words"
Dim words As New Stack(Of String)
words.Push("one")
words.Push("two")
words.Push("three")
Dim row As String
Do While words.Count > 0
    If row <> "" Then row &= " "
    row &= words.Pop()
Loop
Print row
```
```output
three two one
```

### Exercise 6

The function keeps the greatest length it has seen so far. The lengths are 5, about 1.41 and 6, so the result is 6:

```basic title="Solution 6: the longest vector"
Function Longest(points As List(Of Vec2)) As Double
    Dim best As Double
    For Each p As Vec2 In points
        If p.Length() > best Then best = p.Length()
    Next
    Return best
End Function

Dim pts As New List(Of Vec2)
pts.Add(Vec2(3, 4))
pts.Add(Vec2(1, 1))
pts.Add(Vec2(0, 6))
Print "longest " & Longest(pts)
```
```output
longest 6
```
