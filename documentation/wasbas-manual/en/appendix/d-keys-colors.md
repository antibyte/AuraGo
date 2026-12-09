---
id: keys-colors
title: Keys, colors and screen
summary: The KEY_ constants with their codes, the 16 text colors and their RGB equivalents, the RGB function, and the sizes of the text and graphics screens.
---

This appendix lists the values that the screen and the keyboard use. The first part gives the key codes that `KeyDown`
and `KeyHit` take. The second part gives the colors: the 16 numbers of the text screen, and the color that `RGB` makes
for the drawing commands. The last part gives the sizes that the two screens accept, and the values they have when a
program does not set them. The statements are described in chapter [[screen]] and in chapter [[drawing]].

## Key codes {#ref-keycodes}

Every key has a constant named `KEY_` followed by the key's name. `KeyDown` returns True while the key is held down,
and `KeyHit` returns True once for each press. Both take one of these constants. The code of a key is its scan code,
which is the same for all programs and does not depend on the keyboard layout. The table lists all 80 constants in the
order of their codes. Key names that are written in capitals, such as `KEY_ESCAPE`, are the names of the constants, and
they are not case-sensitive.

{{names KEY_ESCAPE, KEY_1, KEY_2, KEY_3, KEY_4, KEY_5, KEY_6, KEY_7, KEY_8, KEY_9, KEY_0, KEY_MINUS, KEY_EQUALS, KEY_BACKSPACE, KEY_TAB, KEY_Q, KEY_W, KEY_E, KEY_R, KEY_T, KEY_Y, KEY_U, KEY_I, KEY_O, KEY_P, KEY_LBRACKET, KEY_RBRACKET, KEY_ENTER, KEY_CTRL, KEY_A, KEY_S, KEY_D, KEY_F, KEY_G, KEY_H, KEY_J, KEY_K, KEY_L, KEY_SEMICOLON, KEY_APOSTROPHE, KEY_GRAVE, KEY_SHIFT, KEY_BACKSLASH, KEY_Z, KEY_X, KEY_C, KEY_V, KEY_B, KEY_N, KEY_M, KEY_COMMA, KEY_PERIOD, KEY_SLASH, KEY_RSHIFT, KEY_ALT, KEY_SPACE, KEY_F1, KEY_F2, KEY_F3, KEY_F4, KEY_F5, KEY_F6, KEY_F7, KEY_F8, KEY_F9, KEY_F10, KEY_F11, KEY_F12, KEY_RCTRL, KEY_RALT, KEY_HOME, KEY_UP, KEY_PGUP, KEY_LEFT, KEY_RIGHT, KEY_END, KEY_DOWN, KEY_PGDN, KEY_INSERT, KEY_DELETE}}

| Constant | Code | Key |
|---|---|---|
| `KEY_ESCAPE` | 1 | Escape |
| `KEY_1` | 2 | 1 |
| `KEY_2` | 3 | 2 |
| `KEY_3` | 4 | 3 |
| `KEY_4` | 5 | 4 |
| `KEY_5` | 6 | 5 |
| `KEY_6` | 7 | 6 |
| `KEY_7` | 8 | 7 |
| `KEY_8` | 9 | 8 |
| `KEY_9` | 10 | 9 |
| `KEY_0` | 11 | 0 |
| `KEY_MINUS` | 12 | - |
| `KEY_EQUALS` | 13 | = |
| `KEY_BACKSPACE` | 14 | Backspace |
| `KEY_TAB` | 15 | Tab |
| `KEY_Q` | 16 | Q |
| `KEY_W` | 17 | W |
| `KEY_E` | 18 | E |
| `KEY_R` | 19 | R |
| `KEY_T` | 20 | T |
| `KEY_Y` | 21 | Y |
| `KEY_U` | 22 | U |
| `KEY_I` | 23 | I |
| `KEY_O` | 24 | O |
| `KEY_P` | 25 | P |
| `KEY_LBRACKET` | 26 | [ |
| `KEY_RBRACKET` | 27 | ] |
| `KEY_ENTER` | 28 | Enter |
| `KEY_CTRL` | 29 | Left Ctrl |
| `KEY_A` | 30 | A |
| `KEY_S` | 31 | S |
| `KEY_D` | 32 | D |
| `KEY_F` | 33 | F |
| `KEY_G` | 34 | G |
| `KEY_H` | 35 | H |
| `KEY_J` | 36 | J |
| `KEY_K` | 37 | K |
| `KEY_L` | 38 | L |
| `KEY_SEMICOLON` | 39 | ; |
| `KEY_APOSTROPHE` | 40 | ' |
| `KEY_GRAVE` | 41 | ` |
| `KEY_SHIFT` | 42 | Left Shift |
| `KEY_BACKSLASH` | 43 | \ |
| `KEY_Z` | 44 | Z |
| `KEY_X` | 45 | X |
| `KEY_C` | 46 | C |
| `KEY_V` | 47 | V |
| `KEY_B` | 48 | B |
| `KEY_N` | 49 | N |
| `KEY_M` | 50 | M |
| `KEY_COMMA` | 51 | , |
| `KEY_PERIOD` | 52 | . |
| `KEY_SLASH` | 53 | / |
| `KEY_RSHIFT` | 54 | Right Shift |
| `KEY_ALT` | 56 | Left Alt |
| `KEY_SPACE` | 57 | Space |
| `KEY_F1` | 59 | F1 |
| `KEY_F2` | 60 | F2 |
| `KEY_F3` | 61 | F3 |
| `KEY_F4` | 62 | F4 |
| `KEY_F5` | 63 | F5 |
| `KEY_F6` | 64 | F6 |
| `KEY_F7` | 65 | F7 |
| `KEY_F8` | 66 | F8 |
| `KEY_F9` | 67 | F9 |
| `KEY_F10` | 68 | F10 |
| `KEY_F11` | 87 | F11 |
| `KEY_F12` | 88 | F12 |
| `KEY_RCTRL` | 157 | Right Ctrl |
| `KEY_RALT` | 184 | Right Alt |
| `KEY_HOME` | 199 | Home |
| `KEY_UP` | 200 | Up arrow |
| `KEY_PGUP` | 201 | Page Up |
| `KEY_LEFT` | 203 | Left arrow |
| `KEY_RIGHT` | 205 | Right arrow |
| `KEY_END` | 207 | End |
| `KEY_DOWN` | 208 | Down arrow |
| `KEY_PGDN` | 209 | Page Down |
| `KEY_INSERT` | 210 | Insert |
| `KEY_DELETE` | 211 | Delete |

The codes are not the codes of the text keys. `KeyDown` is for the keys of the keyboard, and it does not read a
character. To read the characters that the user types, use `InKey` or `Input`, as chapter [[input]] describes.

```basic
Print KEY_ESCAPE
Print KEY_LEFT
Print KEY_DELETE
```
```output
 1
 203
 211
```

## Colors

A text color is a number from 0 to 15. The `Color` statement chooses the foreground, which is the color of the
characters, and the background behind them. The text screen starts with foreground 7 (light gray) and background 0
(black). The text colors have the following values on the screen. The names are the classic QBasic color names, which are
conventional labels. They are not WasBas constants, and a program uses the numbers. The RGB column gives the same
color as a value for the drawing commands, so you can use it in a graphics screen.

| Number | Name | Hex | RGB equivalent |
|---|---|---|---|
| 0 | Black | `#000000` | `RGB(0, 0, 0)` |
| 1 | Blue | `#0000AA` | `RGB(0, 0, 170)` |
| 2 | Green | `#00AA00` | `RGB(0, 170, 0)` |
| 3 | Cyan | `#00AAAA` | `RGB(0, 170, 170)` |
| 4 | Red | `#AA0000` | `RGB(170, 0, 0)` |
| 5 | Magenta | `#AA00AA` | `RGB(170, 0, 170)` |
| 6 | Brown | `#AA5500` | `RGB(170, 85, 0)` |
| 7 | Light gray | `#AAAAAA` | `RGB(170, 170, 170)` |
| 8 | Dark gray | `#555555` | `RGB(85, 85, 85)` |
| 9 | Light blue | `#5555FF` | `RGB(85, 85, 255)` |
| 10 | Light green | `#55FF55` | `RGB(85, 255, 85)` |
| 11 | Light cyan | `#55FFFF` | `RGB(85, 255, 255)` |
| 12 | Light red | `#FF5555` | `RGB(255, 85, 85)` |
| 13 | Light magenta | `#FF55FF` | `RGB(255, 85, 255)` |
| 14 | Yellow | `#FFFF55` | `RGB(255, 255, 85)` |
| 15 | White | `#FFFFFF` | `RGB(255, 255, 255)` |

`Color` accepts only the numbers 0 to 15. The value -1 keeps the color that the screen has. Any other number, such as 16,
raises runtime error [[rt5]]. The `Color` statement has no effect on the colors that `RGB` gives to the drawing
commands, and `RGB` has no effect on the text.

```basic
Color 14, 1
Print "Yellow on blue"
Color 7, 0
Print "Back to the default"
```
```output
Yellow on blue
Back to the default
```

### RGB colors

The drawing commands take a color made by `RGB(red, green, blue)`. Each part is a number from 0 to 255. The result is
a single number, written in hexadecimal as `&HRRGGBB`, where the first two digits are red, the next two green and the
last two blue. Pure red is `RGB(255, 0, 0)`, which is `&HFF0000`.

`RGB` keeps only the lowest eight bits of each part, and it does not report a value above 255. So `RGB(256, 0, 0)` acts
like `RGB(0, 0, 0)`, and `RGB(257, 0, 0)` acts like `RGB(1, 0, 0)`. Check the values that you pass to `RGB`.

The value of a color for the drawing commands is not limited to the 16 text colors. Any combination of the three parts
is a color.

```basic graphics title="The first four text colors as drawn colors"
Screen 320, 60
Cls RGB(0, 0, 0)
Rect 0, 0, 80, 60, RGB(0, 0, 170), True
Rect 80, 0, 80, 60, RGB(170, 0, 0), True
Rect 160, 0, 80, 60, RGB(85, 255, 85), True
Rect 240, 0, 80, 60, RGB(255, 255, 255), True
```

## Screen sizes

Two screens exist, and the program uses them for different things.

| Screen | Opened by | Size | Default |
|---|---|---|---|
| Text | Print, Input and the text statements | 40 or 80 columns, and 25, 43 or 50 rows | 80 columns and 25 rows, cleared |
| Graphics | [[Screen]] and the drawing commands | Width and height from 16 to 2048 pixels | 640 by 360 pixels |

`Screen width, height` opens the graphics screen, and a second call resizes it and clears it. A side outside the range
from 16 to 2048 raises runtime error [[rt5]]. `ScreenWidth()` and `ScreenHeight()` return the current size. The `Width`
statement sets the text screen, with the columns first and the rows second. Its rows argument may be -1, which keeps the
number of rows that the screen has. Other values raise runtime error [[rt5]], and the size does not change.

```basic
Width 40, 25
Print "forty columns"
```
```output
forty columns
```

The `Color` statement sets the colors of the text screen. The `Cls` statement clears the text screen, and it may take a
text color. The graphics screen is cleared with `Cls` and an RGB color, as chapter [[drawing]] describes.
