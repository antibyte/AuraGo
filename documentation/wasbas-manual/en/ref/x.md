---
id: reference-x
title: Xor
summary: The Xor operator, which is True when exactly one of two Boolean values is True, and works bit by bit on whole numbers.
---

This part of the reference covers the one keyword whose name starts with X: the `Xor` operator. Its entry gives the form,
the rules and an example.

## Xor {#ref-xor}

*Operator*

```syntax
*a* Xor *b*
```

The exclusive or of two values. On two `Boolean` values, `Xor` gives `True` when exactly one of them is `True`, and
`False` when both are `True` or both are `False`. On whole numbers it works bit by bit, as the other bitwise operators
do.

#### Parameters
- *a*, *b* — two `Boolean` values, or two whole numbers. A `Boolean` may be mixed with a whole number. The result takes
  the wider of the two integer types.

#### Returns
A `Boolean` when both operands are `Boolean`. Otherwise a whole number of the wider integer type, with the bits of the
two operands combined.

#### Errors
- Compile error [[WB2102]] when an operand is not a `Boolean` and not a whole number, such as a `String`.

#### Remarks
- `Xor` evaluates both operands. Only [[AndAlso]] and [[OrElse]] skip the right operand.
- The operator binds more loosely than the comparisons, so `a > 1 Xor b > 2` compares first and then combines the two
  `Boolean` results. It binds more tightly than [[Eqv]] and [[Imp]].
- A `Boolean` is -1 when it is read as a number, and 0 for `False`. So `True Xor 6` works on the bits of -1 and 6, and the
  result is -7.
- Both conditions of an `Xor` are always evaluated. If the left condition already decides the result, use [[AndAlso]] or
  [[OrElse]] to skip the right one, as those operators do for `And` and `Or`.
- The other bitwise and logical operators, [[And]], [[Or]] and [[Not]], are described in their own entries.

> [!QBASIC]
> QBasic has `XOR` and works bit by bit on whole numbers, as WasBas does. QBasic has no `Boolean` type, so the `True`
> value there is the number -1.

#### Example
```basic
' Xor is True when exactly one side is True; on whole numbers it works bit by bit
Dim a As Boolean = True
Dim b As Boolean = True
Print "True Xor False: " & (True Xor False)
Print "a Xor b: " & (a Xor b)
Print "12 Xor 10: " & (12 Xor 10)
Print "True Xor 6: " & (True Xor 6)
```
```output
True Xor False: True
a Xor b: False
12 Xor 10: 6
True Xor 6: -7
```

The result 6 comes from the bits 1100 and 1010, where each bit is set in exactly one of the two numbers: 0110 is 6.

#### See also
[[And]] · [[Or]] · [[Not]] · [[Eqv]] · [[Imp]] · [[True]] · [[operators]]
