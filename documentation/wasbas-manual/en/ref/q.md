---
id: reference-q
title: Queue to QUOTE
summary: The Queue class with its members, and the QUOTE constant.
---

This part of the reference covers the prelude class `Queue` and the constant `QUOTE`. A queue keeps items in the order in
which they were added, so the first item added is the first one taken out.

## Queue {#cls-queue}

*Type*

```syntax
Dim name As New Queue(Of T)
name.Enqueue(item)
item = name.Dequeue()
```

A `Queue(Of T)` is a first-in, first-out list of values of type `T`. It is a prelude class, so it needs no import. Items
are added at the back with [[Queue.Enqueue]] and taken from the front with [[Queue.Dequeue]]. [[Queue.Peek]] reads the
front item without taking it out. The chapter [[collections]] compares queues with the other collection classes, and
[[generics]] explains the `Of` type parameter.

#### Remarks
- The queue grows as items are added. Its storage is a ring buffer that roughly doubles when it is full.
- `Count` is the number of items in the queue. [[Queue.Clear]] removes all of them.
- A `Dequeue` or a `Peek` on an empty queue raises runtime error 5 (Illegal function call). Check `Count` first when the
  queue may be empty.
- A queue has no default item, so `For Each` over a queue is compile error WB2129. To visit the items, take them out with
  [[Queue.Dequeue]] in a loop that tests `Count`.

#### Example
```basic
' Items come out in the order they went in
Dim jobs As New Queue(Of String)
jobs.Enqueue("print")
jobs.Enqueue("scan")
jobs.Enqueue("mail")
Print "waiting: " & jobs.Count
Print "next: " & jobs.Peek()
Print "took: " & jobs.Dequeue()
Print "took: " & jobs.Dequeue()
Print "waiting: " & jobs.Count
```
```output
waiting: 3
next: print
took: print
took: scan
waiting: 1
```

#### See also
[[collections]] · [[generics]] · [[Stack]] · [[Map]] · [[List]] · [[Queue.New]] · [[Queue.Dequeue]]

### Queue.New {#cls-queue-new}

```syntax
Dim name As New Queue(Of T)
```

Creates an empty queue. The constructor takes no arguments.

#### Parameters
None. The type *T* is given in the `Of` list of the declaration, as in `New Queue(Of Integer)`.

#### Errors
None.

#### Remarks
- A new queue has no items, so `Count` is 0.
- Use `Dim name As New Queue(Of T)`, which creates the queue at the declaration. A variable that is only declared as
  `Dim name As Queue(Of T)` holds `Nothing` until it is given a queue.

#### Example
```basic
' A new queue is empty
Dim work As New Queue(Of Integer)
Print "items at the start: " & work.Count
work.Enqueue(9)
Print "items after one add: " & work.Count
```
```output
items at the start: 0
items after one add: 1
```

#### See also
[[Queue]] · [[Queue.Clear]] · [[classes]]

### Queue.Clear {#cls-queue-clear}

```syntax
name.Clear()
```

Removes every item from the queue.

#### Parameters
None.

#### Errors
None.

#### Remarks
- After `Clear`, `Count` is 0, and a `Dequeue` or a `Peek` raises runtime error 5 until an item is added again.
- The queue can be used again at once: `Enqueue` adds to the empty queue as usual.

#### Example
```basic
' Clear removes the items, and the queue keeps working
Dim tasks As New Queue(Of String)
tasks.Enqueue("a")
tasks.Enqueue("b")
tasks.Clear()
Print "items: " & tasks.Count
tasks.Enqueue("c")
Print "first: " & tasks.Dequeue()
```
```output
items: 0
first: c
```

#### See also
[[Queue]] · [[Queue.Count]] · [[Queue.Dequeue]]

### Queue.Count {#cls-queue-count}

```syntax
name.Count
```

A read-only `Integer` property with the number of items in the queue.

#### Parameters
None. `Count` is a property, so write it without parentheses.

#### Errors
None.

#### Remarks
- `Count` goes up by one for each `Enqueue`, and down by one for each `Dequeue`.
- `Count` is 0 for an empty queue, so `If q.Count > 0 Then` guards a `Dequeue`.

#### Example
```basic
' Count goes up with Enqueue and down with Dequeue
Dim steps As New Queue(Of Integer)
steps.Enqueue(1)
steps.Enqueue(2)
Print "count: " & steps.Count
Print "took: " & steps.Dequeue()
Print "count: " & steps.Count
```
```output
count: 2
took: 1
count: 1
```

#### See also
[[Queue]] · [[Queue.Clear]] · [[Map.Count]]

### Queue.Dequeue {#cls-queue-dequeue}

```syntax
item = name.Dequeue()
```

Removes the front item of the queue and returns it.

#### Parameters
None.

#### Returns
A value of type `T`: the item that was added first among the items still in the queue.

#### Errors
- Runtime error 5 (Illegal function call) when the queue is empty.

#### Remarks
- `Dequeue` changes the queue: the item is gone, and the next item becomes the front.

#### Example
```basic
' Dequeue returns the oldest item; an empty queue is an error
Dim letters As New Queue(Of String)
letters.Enqueue("x")
letters.Enqueue("y")
Print letters.Dequeue()
Print letters.Dequeue()
Print "left: " & letters.Count
```
```output
x
y
left: 0
```

```basic runtime-error=5
' Taking from an empty queue is runtime error 5
Dim none As New Queue(Of Integer)
Print none.Dequeue()
```

#### See also
[[Queue]] · [[Queue.Enqueue]] · [[Queue.Peek]] · [[runtime-errors]]

### Queue.Enqueue {#cls-queue-enqueue}

```syntax
name.Enqueue(item)
```

Adds *item* at the back of the queue.

#### Parameters
- *item* — the value to add, of type `T`.

#### Errors
None.

#### Remarks
- `Enqueue` is a `Sub`, so it has no result to use.
- An item may be added more than once. Each addition is a separate item.

#### Example
```basic
' Enqueue adds at the back, so the front item is still the first one added
Dim jobs As New Queue(Of String)
jobs.Enqueue("first")
jobs.Enqueue("second")
Print "front: " & jobs.Peek()
Print "count: " & jobs.Count
```
```output
front: first
count: 2
```

#### See also
[[Queue]] · [[Queue.Dequeue]] · [[Queue.Peek]]

### Queue.Peek {#cls-queue-peek}

```syntax
item = name.Peek()
```

Returns the front item of the queue without removing it.

#### Parameters
None.

#### Returns
A value of type `T`: the item that the next `Dequeue` would return.

#### Errors
- Runtime error 5 (Illegal function call) when the queue is empty.

#### Remarks
- `Peek` does not change the queue, so `Count` is the same before and after.
- Use `Peek` to look at the next item before deciding whether to take it out.

#### Example
```basic
' Peek reads the front item; the count does not change
Dim ids As New Queue(Of Integer)
ids.Enqueue(42)
Print "peek: " & ids.Peek()
Print "peek again: " & ids.Peek()
Print "count: " & ids.Count
```
```output
peek: 42
peek again: 42
count: 1
```

```basic runtime-error=5
' Peek on an empty queue is runtime error 5
Dim none As New Queue(Of Integer)
Print none.Peek()
```

#### See also
[[Queue]] · [[Queue.Dequeue]] · [[Queue.Count]] · [[runtime-errors]]

## QUOTE {#ref-quote}

*Constant*

```syntax
QUOTE
```

A `String` constant that holds one double quote character (`"`). It lets a program put a quote into a string without
doubling it.

#### Remarks
- `QUOTE` is a constant, so it cannot be assigned to.
- Inside a string literal, a double quote is written as two double quotes, as in `"say ""hi"""`. `QUOTE` is the easier
  form when the quote is joined with `&`.
- Its length is 1, so `Len(QUOTE)` is 1, and its character code is 34.
- The other built-in text constants are `LF` for a line feed and `TAB` for a horizontal tab. [[strings]] lists them.

#### Example
```basic
' QUOTE joins a quote character into a string
Print QUOTE & "q" & QUOTE
Print "[" & Len(QUOTE) & "]"
```
```output
"q"
[1]
```

#### See also
[[strings]] · [[Asc]] · [[Chr]] · [[Len]] · [[Print]]
