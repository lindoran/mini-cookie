# BASIC on the mini-cookie

A Microsoft style BASIC for the 1802, re-implemented with SE BASIC 4's number format. It is loaded from the card as
`BASIC.BIN` (see [boot.md](boot.md)). How it is put together: [internals.md](internals.md).

Every block marked `basic` is run by `../basic/t/docs.js`, and the block headed `output` under it is what BASIC prints.
In an example made only of numbered lines, the test types `RUN` after them. It leaves out the closing `OK`.

## Typing and running

A line that starts with a number is stored; any other line runs at once. A line number on its own deletes that line.
Line numbers are 0-63999 and a line holds 118 characters. Keywords and names may be typed in either case. Several
statements on a line are separated by `:`. Backspace or DEL erases, Esc or Ctrl-C drops the line being typed.

| Command | Effect |
|---|---|
| `RUN` | Clear variables and start at the first line. `RUN "NAME"` loads a program first |
| `LIST` | All lines; `LIST 20`, `LIST 20-`, `LIST -40`, `LIST 20-40` |
| `NEW` | Erase the program and variables |
| `BYE` | Restart the machine as reset does: the boot ROM waits for Enter |

```basic
10 PRINT "one"
20 PRINT "two"
30 PRINT "three"
LIST 20-
```
```output
20 PRINT "two"
30 PRINT "three"
```

Any key typed while a program is printing stops it with `BREAK IN n`, and that character is lost. A key typed while
nothing is being sent is missed, so **a loop that prints nothing can only be stopped by reset**. There is no `CONT`.

## Numbers and variables

Numbers are 40 bit floating point, printed with up to 9 digits, to about 1.7E38. Numeric variables are `A`-`Z` and
`A0`-`Z9`. String variables add `$` and are separate (`A` and `A$` differ). Longer names are a syntax error. `LET` is
optional.

```basic
10 LET A=1/3:A1=A*3:A$="text"
20 PRINT A;A1;A$
30 PRINT 1234567890;.5;-2
```
```output
 .333333333  1 text
 1.23456789E+09  .5 -2
```

## Operators

From first to last applied: `^`; unary `-` `+`; `*` `/`; `+` `-`; `=` `<>` `<` `>` `<=` `>=`; `NOT`; `AND`; `OR`.
A comparison is -1 when true and 0 when false. `AND`, `OR` and `NOT` work bit by bit on 16 bit values. `+` also joins
strings, and the comparisons also work on strings.

```basic
10 PRINT 2+3*4;-2^2;2^.5
20 PRINT 2<3;2=3;5 AND 3;5 OR 2;NOT 0
30 PRINT "abc"<"abd";"ab"+"cd"
```
```output
 14 -4  1.41421356 
-1  0  1  7 -1 
-1 abcd
```

A negative number can be raised only to a whole power. `+ - * /` do not report overflow.

## Output and input

`PRINT` (or `?`) takes a list. `;` joins items, `,` moves to the next 14 column zone, and either at the end holds the
line. `TAB(n)` (only in `PRINT`, 0-255) moves to column `n`, counted from 0, unless already there or past it. A number
is printed with a space after it and, if positive, a space before. `CLS` clears the screen with ANSI codes.

```basic
10 PRINT "a","b";"c"
20 ? TAB(5);"x";
30 PRINT "y"
```
```output
a             bc
     xy
```

`INPUT ["prompt";] var[,var]` reads one typed line **for each variable**. A string takes the whole line, commas
included, with surrounding quotes removed. Text that is not a number, typed for a numeric variable, stops the program
with a syntax error.

```basic
10 INPUT "N";A,B$
20 PRINT A*2;B$
```
```input
21
hello, world
```
```output
N? 21
? hello, world
 42 hello, world
```

## Flow of control

| Statement | Notes |
|---|---|
| `GOTO n`, `GOSUB n`, `RETURN` | `n` is a number, not an expression |
| `IF x THEN ... [ELSE ...]` | Non-zero is true. After `THEN` or `ELSE`: a line number or statements. `IF x GOTO n` also works |
| `ON x GOTO a,b,..`, `ON x GOSUB a,b,..` | `x` is truncated; 0 or past the end of the list carries on |
| `FOR v=a TO b [STEP s]`, `NEXT [v[,v]]` | The body always runs at least once; `v` cannot be an array element |
| `END`, `STOP` | `STOP` prints `BREAK IN n` |
| `REM` | The rest of the line is a comment |

```basic
10 FOR I=3 TO 1 STEP -1:PRINT I;:NEXT I:PRINT
20 FOR J=5 TO 1:PRINT "once":NEXT
30 ON 2 GOSUB 100,200
40 IF I<1 THEN PRINT "low" ELSE PRINT "high"
50 END:REM the subroutines follow
100 PRINT "first":RETURN
200 PRINT "second":RETURN
```
```output
 3  2  1 
once
second
low
```

`ELSE` belongs to the nearest `IF` on the same line that has none. `IF` and `ELSE` do not reach past their line.

```basic
10 PRINT "a"
20 STOP
```
```output
a

BREAK IN 20
```

## Stored data

`DATA` holds items as typed; quote a string that contains `,` or `:`. `READ` takes them in order, an empty numeric
item reads as 0, and `RESTORE [line]` rewinds. Put `DATA` on a line of its own.

```basic
10 DATA 1,"a,b", c d
20 READ A,B$,C$:PRINT A;B$;"/";C$
30 RESTORE:READ Z:PRINT Z
40 RESTORE 10:READ Y:PRINT Y
```
```output
 1 a,b/c d
 1 
 1 
```

## Arrays

`DIM A(n)`, `DIM A$(n,m)`: up to 4 dimensions, subscripts from 0. Without `DIM` every dimension is 0-10. `RUN` and
`NEW` discard arrays. Program and arrays share one space; its size is in [internals.md](internals.md#ram-used-by-basic).

```basic
10 DIM A$(2,3):A$(2,3)="corner"
20 B(10)=5
30 PRINT A$(2,3);B(10)
```
```output
corner 5 
```

## Functions

| Function | Value |
|---|---|
| `ABS(x)`, `SGN(x)` | Size; -1, 0 or 1 |
| `INT(x)` | Rounded down |
| `SQR(x)` | Square root |
| `SIN(x)`, `COS(x)`, `ATN(x)` | Radians |
| `LOG(x)`, `EXP(x)` | Natural logarithm and its inverse |
| `RND(x)` | `x>0` next number between 0 and 1; `x=0` the last again; `x<0` start a sequence chosen by `x` |
| `PEEK(a)` | Byte at address `a` |
| `EOF(n)` | -1 when data file `n` has nothing left |
| `USR(a[,x])` | Run machine code; see below |

```basic
10 PRINT ABS(-4);SGN(-2);INT(-3.5);SQR(16)
20 PRINT SIN(1);COS(0);ATN(1)*4
30 PRINT LOG(EXP(2))
40 X=RND(-7):A=RND(1):B=RND(-7):PRINT A=RND(1);RND(0)=A
```
```output
 4 -1 -4  4 
 .841470985  1  3.14159265 
 2 
-1 -1 
```

Every boot starts the same `RND` sequence, and `RUN` does not reset it. `SIN` and `COS` lose digits as the argument
grows and fail from 2^24.

## Strings

Up to 255 characters. Strings have their own space ([size](internals.md#ram-used-by-basic)).

| Function | Value |
|---|---|
| `LEFT$(s,n)`, `RIGHT$(s,n)` | First or last `n` characters |
| `MID$(s,p[,n])` | From position `p` (first is 1). It cannot be assigned to |
| `LEN(s)` | Length |
| `CHR$(n)`, `ASC(s)` | Character for a code 0-255, and the code of the first character |
| `STR$(x)`, `VAL(s)` | Number to string (keeps the leading space), and back |

```basic
10 A$="hello"
20 PRINT LEFT$(A$,2);" ";MID$(A$,2,3);" ";RIGHT$(A$,2);" ";MID$(A$,3)
30 PRINT LEN(A$);ASC("A");CHR$(66)
40 PRINT STR$(5)+"!";VAL("12x")
```
```output
he ell lo llo
 5  65 B
 5! 12 
```

## Program files

Files are on the card's root directory with 8.3 names. See [filesystem.md](filesystem.md).

| Statement | Effect |
|---|---|
| `SAVE "NAME"` | Write the program as text. `.BAS` is added if there is no extension |
| `LOAD "NAME"` | Replace the program. Takes any text file, as if typed |
| `FILES` | List the directory |
| `KILL "NAME"` | Delete a file. Give the extension |
| `BSAVE "NAME",a,n` | Write `n` bytes from address `a` |
| `BLOAD "NAME",a` | Read a file to address `a` |

The name is a quoted literal.

```basic
10 PRINT "saved"
SAVE "DEMO"
NEW
LOAD "DEMO"
RUN
KILL "DEMO.BAS"
LOAD "DEMO"
```
```output
saved

?FILE NOT FOUND
```

```basic
KILL "BASIC.BIN"
POKE 62000,65:BSAVE "NOTE.TXT",62000,1
FILES
```
```output
NOTE    .TXT  1
```

```basic
POKE 62000,65:BSAVE "ONE.BIN",62000,1
POKE 62000,0:BLOAD "ONE.BIN",62000:PRINT PEEK(62000)
```
```output
 65 
```

## Data files

| Statement | Effect |
|---|---|
| `OPEN "O",#1,"NAME"` | Open for writing, replacing the file. `"I"` opens for reading |
| `PRINT#1,list` | Write a line, laid out as by `PRINT` |
| `INPUT#1,a,b$` | Read one line into each variable |
| `EOF(1)` | -1 when nothing is left |
| `CLOSE#1`, `CLOSE` | Close the named channels, or both |

Channels are 1 and 2 (`#` is optional in `OPEN` and `CLOSE`). The name takes no default extension. There is no append.

```basic
10 OPEN "O",#1,"LOG.DAT"
20 PRINT#1,42:PRINT#1,"one, two"
30 CLOSE#1
40 OPEN "I",#1,"LOG.DAT"
50 INPUT#1,N,S$
60 PRINT N;S$;EOF(1)
70 CLOSE
```
```output
 42 one, two-1 
```

- **One value per line.** A comma does not split a line, so write with one `PRINT#` per variable read back.
- A line longer than 118 characters is cut. Quotes around a string are dropped.
- Files close at `END` or the end of the program, on `STOP`, break or any error, and on `RUN`, `NEW`, `LOAD`, `SAVE`,
  `BYE` or editing a line. **Data is safe only once closed.**
- Channel 1 is shared with `BLOAD`, channel 2 with `BSAVE`.

## Machine code

`POKE a,v` stores a byte (only the low 8 bits of `v`). Addresses may be given as 0-65535, or negative to count back
from 65536. `F230-F2FF` (62000-62207) is free for small routines.

`CALL a[,x]` runs the routine at `a`. `USR(a[,x])` runs it and returns a value. This example puts in a routine that
doubles its argument:

```basic
10 DATA 143,254,175,159,126,191,213
20 FOR I=0 TO 6:READ B:POKE 62000+I,B:NEXT
30 CALL 62000
40 PRINT USR(62000,21);PEEK(62006)
```
```output
 42  213 
```

- The routine is entered by SCRT call with `P = 3` and `X = 2`, and returns with `SEP R5`.
- `x` is -32768..65535 and arrives in `RF` (0 if left out). `USR` returns `RF` as **signed** -32768..32767.
- Keep `R2` (pop what you push), `R4-R6` and `RE.0`. BASIC saves `R7` and `R1`. Leave BASIC's RAM alone.
- A routine cannot be broken with a key. `LBR 8003h` gives up and returns to the prompt.
- Console, SD, file and floating point routines are listed in [`entry.inc`](../basic/entry.inc), and
  [`mlrt.asm`](../basic/t/mlrt.asm) is a worked example.

## Error messages

In a program the message ends `IN` and the line number.

| Message | Cause |
|---|---|
| `?SYNTAX ERROR` | Not understood, including unknown words and long names |
| `?TYPE MISMATCH` | A string where a number is needed, or the reverse |
| `?ILLEGAL QUANTITY` | A value out of range |
| `?OVERFLOW` | `EXP` or `^` past 1.7E38 |
| `?DIVISION BY ZERO` | |
| `?UNDEFINED LINE` | `GOTO`, `GOSUB` and the like to a missing line |
| `?RETURN WITHOUT GOSUB`, `?NEXT WITHOUT FOR` | |
| `?OUT OF DATA` | `READ` past the last item |
| `?BAD SUBSCRIPT`, `?REDIM'D ARRAY` | |
| `?OUT OF MEMORY` | Program or arrays too big, or nesting too deep |
| `?OUT OF STRING SPACE`, `?STRING TOO LONG`, `?FORMULA TOO COMPLEX` | |
| `?FILE NOT FOUND`, `?DISK FULL` | |
| `?FILE ERROR nn` | 01 no card, 05 already open, 08 read past the end, 09 not open, 0C wrong mode |

```basic
10 DIM A(2):PRINT A(3)
```
```output

?BAD SUBSCRIPT IN 10
```

## Limits and differences

- No `CONT`, `CHAIN`, subdirectories, `DEF FN` or `INKEY$`.
- A syntax error inside `INPUT` ends the program instead of asking again.
- Reading a string variable makes a temporary copy. With string space completely full, free some first (`A$=""`).
- The last of 9 digits can be wrong for very large or very small numbers.
- Tested only in the emulator. No hardware has been assembled.
