---
id: reference-x
title: XmlAttr to Xor
summary: Read, query, edit and serialize XML or combine values with Xor.
---

Use `/` for the root or an absolute path like `/feed/item[2]/title`. Names are case-sensitive. Brackets count matching siblings from one. Without brackets the first match wins. [[XmlChild]] instead indexes all element children from zero. The XML subset accepts ASCII names with literal prefixes, quoted attributes, CDATA, numeric references and the five predefined entities. Comments and processing instructions are discarded. DTDs and external entities are rejected. Limits are 1 MiB of UTF-8, 64 levels and 16384 elements.

## XlsxCreate {#ref-xlsxcreate}

{{signatures XlsxCreate}}

Creates a workbook in data. Requires `xlsx`.

#### Parameters
- *path* — text.
- *workbook* — JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print XlsxCreate("data/example.txt", "{}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## XmlAttr {#ref-xmlattr}

{{signatures XmlAttr}}

Reads a named attribute with entities decoded.

#### Parameters
- *document* — the document as a string.
- *path* — an absolute element path or `/` for the root.
- *name* — the exact name to look up or set.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Serialization escapes text and sorts attributes. Use [[XmlValid]] to check the input before reading it.

#### Example
```basic
Print XmlAttr("<a n='7'/>", "/", "n")
```
```output
7
```

#### See also
[[XmlValid]] · [[XmlText]] · [[XmlGet]] · [[XmlSetAttr]]

## XmlChild {#ref-xmlchild}

{{signatures XmlChild}}

Serializes the child element at a zero-based index.

#### Parameters
- *document* — the document as a string.
- *path* — an absolute element path or `/` for the root.
- *index* — a zero-based integer.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Serialization escapes text and sorts attributes. Use [[XmlValid]] to check the input before reading it.

#### Example
```basic
Print XmlChild("<a><b>3</b></a>", "/", 0)
```
```output
<b>3</b>
```

#### See also
[[XmlValid]] · [[XmlText]] · [[XmlGet]] · [[XmlSetAttr]]

## XmlCount {#ref-xmlcount}

{{signatures XmlCount}}

Counts direct child elements, ignoring text and comments.

#### Parameters
- *document* — the document as a string.
- *path* — an absolute element path or `/` for the root.

#### Returns
An Integer.

#### Errors
Invalid input returns 0.

#### Remarks
Serialization escapes text and sorts attributes. Use [[XmlValid]] to check the input before reading it.

#### Example
```basic
Print XmlCount("<a><b/><c/></a>", "/")
```
```output
 2
```

#### See also
[[XmlValid]] · [[XmlText]] · [[XmlGet]] · [[XmlSetAttr]]

## XmlError {#ref-xmlerror}

{{signatures XmlError}}

Returns a diagnostic for unsupported XML or an empty string on success.

#### Parameters
- *document* — the document as a string.

#### Returns
A String.

#### Errors
The diagnostic is returned as text.

#### Remarks
Serialization escapes text and sorts attributes. Use [[XmlValid]] to check the input before reading it.

#### Example
```basic
Print XmlError("<a>")
```
```output
Invalid XML
```

#### See also
[[XmlValid]] · [[XmlText]] · [[XmlGet]] · [[XmlSetAttr]]

## XmlEscape {#ref-xmlescape}

{{signatures XmlEscape}}

Escapes text for XML content and quoted attributes.

#### Parameters
- *value* — plain text.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Serialization escapes text and sorts attributes. Use [[XmlValid]] to check the input before reading it.

#### Example
```basic
Print XmlEscape("a<b")
```
```output
a&lt;b
```

#### See also
[[XmlValid]] · [[XmlText]] · [[XmlGet]] · [[XmlSetAttr]]

## XmlGet {#ref-xmlget}

{{signatures XmlGet}}

Serializes the selected element as XML.

#### Parameters
- *document* — the document as a string.
- *path* — an absolute element path or `/` for the root.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Serialization escapes text and sorts attributes. Use [[XmlValid]] to check the input before reading it.

#### Example
```basic
Print XmlGet("<a><b>4</b></a>", "/a/b")
```
```output
<b>4</b>
```

#### See also
[[XmlValid]] · [[XmlText]] · [[XmlSetAttr]]

## XmlName {#ref-xmlname}

{{signatures XmlName}}

Reads the selected element name, including any prefix.

#### Parameters
- *document* — the document as a string.
- *path* — an absolute element path or `/` for the root.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Serialization escapes text and sorts attributes. Use [[XmlValid]] to check the input before reading it.

#### Example
```basic
Print XmlName("<city/>", "/")
```
```output
city
```

#### See also
[[XmlValid]] · [[XmlText]] · [[XmlGet]] · [[XmlSetAttr]]

## XmlSetAttr {#ref-xmlsetattr}

{{signatures XmlSetAttr}}

Sets an attribute to plain text and returns the new XML.

#### Parameters
- *document* — the document as a string.
- *path* — an absolute element path or `/` for the root.
- *name* — the exact name to look up or set.
- *value* — plain text.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Serialization escapes text and sorts attributes. Use [[XmlValid]] to check the input before reading it.

#### Example
```basic
Print XmlSetAttr("<a/>", "/", "n", "5")
```
```output
<a n="5"/>
```

#### See also
[[XmlValid]] · [[XmlText]] · [[XmlGet]]

## XmlSetText {#ref-xmlsettext}

{{signatures XmlSetText}}

Replaces element contents with plain text and returns the new XML.

#### Parameters
- *document* — the document as a string.
- *path* — an absolute element path or `/` for the root.
- *value* — plain text.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
All previous child elements are removed. Pass unescaped text. The original document stays unchanged.

#### Example
```basic
Print XmlSetText("<a/>", "/", "A&B")
```
```output
<a>A&amp;B</a>
```

#### See also
[[XmlValid]] · [[XmlText]] · [[XmlGet]] · [[XmlSetAttr]]

## XmlText {#ref-xmltext}

{{signatures XmlText}}

Joins all descendant text and CDATA in document order.

#### Parameters
- *document* — the document as a string.
- *path* — an absolute element path or `/` for the root.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Serialization escapes text and sorts attributes. Use [[XmlValid]] to check the input before reading it.

#### Example
```basic
Print XmlText("<a>A<b>B</b></a>", "/a")
```
```output
AB
```

#### See also
[[XmlValid]] · [[XmlGet]] · [[XmlSetAttr]]

## XmlValid {#ref-xmlvalid}

{{signatures XmlValid}}

Returns 1 for a supported XML document and 0 otherwise.

#### Parameters
- *document* — the document as a string.

#### Returns
An Integer.

#### Errors
Invalid input returns 0.

#### Remarks
Serialization escapes text and sorts attributes. Use [[XmlValid]] to check the input before reading it.

#### Example
```basic
Print XmlValid("<a/>")
```
```output
 1
```

#### See also
[[XmlText]] · [[XmlGet]] · [[XmlSetAttr]]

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
