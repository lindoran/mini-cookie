# BASIC on the mini-cookie

This is a Microsoft style BASIC. If you have used BASIC on an 8-bit home computer, most of it will be familiar.

- [Getting started](#getting-started)
- [Numbers, text and arithmetic](#numbers-text-and-arithmetic)
- [Printing and typing in](#printing-and-typing-in)
- [Decisions and loops](#decisions-and-loops)
- [Lists of values](#lists-of-values)
- [Functions](#functions)
- [Working with strings](#working-with-strings)
- [Saving programs](#saving-programs)
- [Reading and writing data](#reading-and-writing-data)
- [Machine code](#machine-code)
- [When something goes wrong](#when-something-goes-wrong)

Each example says what it shows, then gives what to type and what BASIC prints. Type `NEW` before trying one, so that
nothing is left over from the last. Where an example is all numbered lines, type `RUN` after it. The `OK` that BASIC
prints when it has finished is left out.

## Getting started

BASIC is loaded from the SD card when the machine starts (see [boot.md](boot.md)). It then prints `OK` and waits.

- A line **without** a number runs straight away.
- A line **with** a number is kept as part of your program. Lines run in number order, from 0 to 63999.
- Typing a number on its own deletes that line.
- Several statements can share a line if you put `:` between them.
- Capitals and small letters both work. A line can hold 118 characters.
- Backspace or DEL rubs out a character. Esc or Ctrl-C throws the line away.

| To | Type |
|---|---|
| Run the program | `RUN`, or `RUN "NAME"` to load it first |
| Show the program | `LIST`, or part of it: `LIST 20`, `LIST 20-`, `LIST -40`, `LIST 20-40` |
| Start again | `NEW` erases the program and variables |
| Restart the machine | `BYE`, then press Enter |

**Example: lines are sorted by number, and `LIST` can show part of a program.** The lines are typed out of order.
`LIST 20-` asks for line 20 onwards.

```basic
30 PRINT "third"
10 PRINT "first"
20 PRINT "second"
LIST 20-
```

It prints:

```output
20 PRINT "second"
30 PRINT "third"
```

To stop a program that is printing, press any key. It stops with `BREAK IN` and the line number. There is no way to
carry on from there. **A loop that prints nothing cannot be stopped from the keyboard**; you have to reset.

## Numbers, text and arithmetic

A **number variable** is one letter, or a letter and a digit: `A`, `X`, `B7`. A **string variable** holds text and ends
in `$`: `N$`. `A` and `A$` are two different variables. Longer names are not allowed. You can write `LET A=1`, but
`A=1` does the same.

**Example: storing a number and some text.**

```basic
10 LET A=6
20 N$="apples"
30 PRINT A;N$
```

It prints:

```output
 6 apples
```

A number is printed with a space after it. A positive number also has a space in front, where a minus sign would go.

**Example: how precise numbers are.** Up to 9 digits are shown, and very large numbers switch to `E` notation. The
largest is about 1.7E38.

```basic
PRINT 1/3
PRINT 1234567890
```

It prints:

```output
 .333333333 
 1.23456789E+09 
```

### Operators

| Symbol | Meaning |
|---|---|
| `^` | To the power of |
| `*` `/` | Multiply, divide |
| `+` `-` | Add, subtract. `+` also joins strings |
| `=` `<>` `<` `>` `<=` `>=` | Compare. The answer is -1 for true, 0 for false |
| `NOT` `AND` `OR` | Logic, working bit by bit on 16-bit values |

They are applied in the order of the table, top first. A minus sign in front of a number comes just after `^`. Brackets
change the order.

**Example: which operator goes first.** Multiplying happens before adding unless brackets say otherwise, and `^` happens
before the minus sign.

```basic
PRINT "2+3*4 is";2+3*4
PRINT "(2+3)*4 is";(2+3)*4
PRINT "-2^2 is";-2^2
```

It prints:

```output
2+3*4 is 14 
(2+3)*4 is 20 
-2^2 is-4 
```

**Example: true and false.** A comparison gives a number, which `AND`, `OR` and `NOT` can combine.

```basic
PRINT "2<3 gives";2<3
PRINT "2=3 gives";2=3
PRINT "NOT 0 gives";NOT 0
PRINT "5 AND 3 gives";5 AND 3
PRINT "5 OR 2 gives";5 OR 2
```

It prints:

```output
2<3 gives-1 
2=3 gives 0 
NOT 0 gives-1 
5 AND 3 gives 1 
5 OR 2 gives 7 
```

A negative number can only be raised to a whole power. Arithmetic with `+ - * /` does not report a result that is too
large.

## Printing and typing in

`PRINT` (or `?` for short) takes a list of things to show:

- `;` puts the next item right after the last one.
- `,` moves to the next column. Columns are 14 characters wide.
- `;` or `,` at the end keeps the next `PRINT` on the same line.
- `TAB(n)` moves to position `n` (0 to 255, counting from 0). It never moves backwards.

`CLS` clears the screen, on a terminal that understands ANSI codes.

**Example: laying out a small table.** The comma lines up the second column.

```basic
10 PRINT "ITEM","COUNT"
20 PRINT "pears",12
30 PRINT "figs",3
```

It prints:

```output
ITEM          COUNT
pears          12 
figs           3 
```

**Example: staying on one line, and jumping to a position.**

```basic
10 PRINT "one ";
20 PRINT "line"
30 ? TAB(8);"indented"
```

It prints:

```output
one line
        indented
```

`INPUT` asks for a value. You can give it a prompt: `INPUT "AGE";A`. **Each variable gets its own line** of typing. A
string takes the whole line, commas and all. If you type something that is not a number when a number is wanted, the
program stops with a syntax error.

**Example: asking for a number and a name.** The first variable has the prompt; the second is asked for with just `?`.

```basic
10 INPUT "AGE";A,N$
20 PRINT N$;" will be";A+1
```

You type:

```input
41
Smith, Jo
```

It prints:

```output
AGE? 41
? Smith, Jo
Smith, Jo will be 42 
```

## Decisions and loops

### IF

`IF` something `THEN` do this `ELSE` do that. The `ELSE` part is optional. After `THEN` or `ELSE` you can put statements
or a line number, and `IF X=1 GOTO 100` also works. Everything must be on one line.

**Example: choosing between two messages.** The same test is made with two values.

```basic
10 FOR I=1 TO 2
20 IF I=1 THEN PRINT "I is one" ELSE PRINT "I is not one"
30 NEXT
```

It prints:

```output
I is one
I is not one
```

### FOR and NEXT

`FOR I=1 TO 10` repeats everything up to `NEXT`. Add `STEP` to count by something other than 1.

**Example: counting down.**

```basic
10 FOR I=3 TO 1 STEP -1
20 PRINT I;
30 NEXT I
40 PRINT "go"
```

It prints:

```output
 3  2  1 go
```

**Example: a loop always runs at least once,** even when the start is already past the end.

```basic
10 FOR J=5 TO 1
20 PRINT "ran with J =";J
30 NEXT
```

It prints:

```output
ran with J = 5 
```

### GOTO, GOSUB and ON

`GOTO` jumps to a line. `GOSUB` jumps to a subroutine and `RETURN` comes back. `ON X GOSUB 100,200` picks the first line
if `X` is 1, the second if it is 2, and so on. If `X` is 0 or past the end of the list, nothing is picked. `ON X GOTO`
works the same way. The line numbers must be written as numbers; you cannot calculate them.

`END` finishes the program. `STOP` finishes it and says where. `REM` starts a comment.

**Example: picking a subroutine from a list.** `ON` is given 2, so it calls the second one.

```basic
10 ON 2 GOSUB 100,200
20 PRINT "back again"
30 END:REM subroutines follow
100 PRINT "first":RETURN
200 PRINT "second":RETURN
```

It prints:

```output
second
back again
```

**Example: `STOP` reports the line it stopped on.**

```basic
10 PRINT "working"
20 STOP
```

It prints:

```output
working

BREAK IN 20
```

## Lists of values

### DATA and READ

`DATA` holds values inside the program and `READ` takes them one at a time. `RESTORE` goes back to the start, or
`RESTORE 20` to the `DATA` at line 20. Put quotes around a value that contains a comma or a colon.

**Example: reading names and scores until they run out.**

```basic
10 FOR I=1 TO 2
20 READ N$,S
30 PRINT N$;" scored";S
40 NEXT
50 DATA "Smith, Jo",7,Lee,9
```

It prints:

```output
Smith, Jo scored 7 
Lee scored 9 
```

**Example: reading the same value twice with `RESTORE`.**

```basic
10 DATA 5
20 READ A
30 RESTORE
40 READ B
50 PRINT A;B
```

It prints:

```output
 5  5 
```

### Arrays

An array is a numbered set of variables. `DIM A(20)` makes `A(0)` to `A(20)`. Text arrays work too: `DIM N$(5)`. There
can be up to 4 dimensions, as in `DIM B(3,3)`. Without a `DIM`, each dimension runs from 0 to 10.

**Example: filling an array in a loop and reading it back.**

```basic
10 DIM S(3)
20 FOR I=0 TO 3:S(I)=I*I:NEXT
30 FOR I=0 TO 3:PRINT S(I);:NEXT
```

It prints:

```output
 0  1  4  9 
```

**Example: a grid of text, using two dimensions.**

```basic
10 DIM G$(2,2)
20 G$(1,2)="X"
30 PRINT "row 1, column 2 holds ";G$(1,2)
```

It prints:

```output
row 1, column 2 holds X
```

`RUN` and `NEW` clear arrays. How much room you have is listed in [internals.md](internals.md#ram-used-by-basic).

## Functions

| Function | Gives |
|---|---|
| `ABS(x)` | The size of `x`, without its sign |
| `SGN(x)` | -1, 0 or 1 according to the sign of `x` |
| `INT(x)` | `x` rounded down |
| `SQR(x)` | Square root |
| `SIN(x)` `COS(x)` `ATN(x)` | Trigonometry, in radians |
| `LOG(x)` `EXP(x)` | Natural logarithm, and its opposite |
| `RND(x)` | A random number from 0 up to 1 |
| `PEEK(a)` | The byte in memory at address `a` |
| `EOF(n)` | -1 when a data file has been read to the end |
| `USR(a)` | Runs machine code (see [Machine code](#machine-code)) |

**Example: rounding and signs.** `INT` rounds down, so a negative number moves away from zero.

```basic
PRINT "INT(3.5) is";INT(3.5)
PRINT "INT(-3.5) is";INT(-3.5)
PRINT "ABS(-4) is";ABS(-4)
PRINT "SGN(-4) is";SGN(-4)
```

It prints:

```output
INT(3.5) is 3 
INT(-3.5) is-4 
ABS(-4) is 4 
SGN(-4) is-1 
```

**Example: roots, angles and logarithms.** Multiplying `ATN(1)` by 4 is the usual way to get pi.

```basic
PRINT "root of 16:";SQR(16)
PRINT "pi:";ATN(1)*4
PRINT "sine and cosine of 0:";SIN(0);COS(0)
PRINT "LOG(EXP(2)):";LOG(EXP(2))
```

It prints:

```output
root of 16: 4 
pi: 3.14159265 
sine and cosine of 0: 0  1 
LOG(EXP(2)): 2 
```

`SIN` and `COS` become less accurate for large angles, and stop working from 16777216.

`RND(1)` gives the next random number and `RND(0)` repeats the last one. A negative argument starts a sequence that you
can repeat. The machine starts with the same sequence every time it boots.

**Example: getting the same random numbers twice.** Starting from -7 both times gives the same next number.

```basic
10 X=RND(-7):A=RND(1)
20 X=RND(-7):B=RND(1)
30 IF A=B THEN PRINT "same number again"
```

It prints:

```output
same number again
```

## Working with strings

A string can hold up to 255 characters.

| Function | Gives |
|---|---|
| `LEFT$(s,n)` | The first `n` characters |
| `RIGHT$(s,n)` | The last `n` characters |
| `MID$(s,p,n)` | `n` characters starting at position `p`; leave out `n` for the rest. The first position is 1 |
| `LEN(s)` | How many characters |
| `CHR$(n)` | The character with code `n` (0 to 255) |
| `ASC(s)` | The code of the first character |
| `STR$(x)` | A number turned into a string |
| `VAL(s)` | A string turned into a number |

`MID$` can only be used to take characters out, not to change them.

**Example: taking pieces out of a word.**

```basic
10 W$="cookie"
20 PRINT LEFT$(W$,3)
30 PRINT RIGHT$(W$,3)
40 PRINT MID$(W$,2,3)
50 PRINT LEN(W$)
```

It prints:

```output
coo
kie
ook
 6 
```

**Example: characters and their codes.**

```basic
PRINT ASC("A")
PRINT CHR$(66)
```

It prints:

```output
 65 
B
```

**Example: changing between numbers and strings.** `STR$` keeps the space in front of a positive number. `VAL` reads as
far as it can.

```basic
PRINT "["+STR$(5)+"]"
PRINT VAL("12 apples")+1
```

It prints:

```output
[ 5]
 13 
```

## Saving programs

Programs are kept on the SD card as ordinary text. Names are up to 8 characters with an extension of up to 3, and go in
quotes. Only the top folder of the card is used.

| To | Type |
|---|---|
| Save the program | `SAVE "NAME"` (`.BAS` is added for you) |
| Load a program | `LOAD "NAME"` |
| See what is on the card | `FILES` |
| Delete a file | `KILL "NAME.BAS"` (give the extension) |

**Example: saving a program, clearing memory and loading it back.**

```basic
10 PRINT "I was saved"
SAVE "DEMO"
NEW
LOAD "DEMO"
RUN
```

It prints:

```output
I was saved
```

**Example: deleting a file.** Loading it afterwards fails.

```basic
10 PRINT "short lived"
SAVE "TEMP"
KILL "TEMP.BAS"
LOAD "TEMP"
```

It prints:

```output

?FILE NOT FOUND
```

`BSAVE "NAME",a,n` writes `n` bytes of memory from address `a` to a file, and `BLOAD "NAME",a` reads a file back to
address `a`. They are mainly for machine code.

**Example: saving one byte of memory and getting it back.** The byte is wiped in between.

```basic
POKE 62000,65
BSAVE "ONE.BIN",62000,1
POKE 62000,0
BLOAD "ONE.BIN",62000
PRINT PEEK(62000)
```

It prints:

```output
 65 
```

**Example: listing the card.** `BASIC.BIN` is deleted first to keep the list short (do not do this on your own card).

```basic
KILL "BASIC.BIN"
POKE 62000,65:BSAVE "NOTE.TXT",62000,1
FILES
```

It prints:

```output
NOTE    .TXT  1
```

## Reading and writing data

A program can keep its own data in files. You open a file on channel 1 or 2, use it, and close it.

| Statement | Does |
|---|---|
| `OPEN "O",#1,"NAME"` | Opens a file for writing. An existing file is replaced |
| `OPEN "I",#1,"NAME"` | Opens a file for reading |
| `PRINT#1,...` | Writes a line, laid out as `PRINT` would |
| `INPUT#1,A,B$` | Reads one line into each variable |
| `EOF(1)` | -1 when there is nothing left to read |
| `CLOSE#1` or `CLOSE` | Closes one channel, or both |

Give the whole file name, including any extension. You cannot add to the end of an existing file.

**Example: writing two values and reading them back.** Each value goes on its own line, because `INPUT#` reads a line
for each variable.

```basic
10 OPEN "O",#1,"SCORE.DAT"
20 PRINT#1,"Smith, Jo"
30 PRINT#1,42
40 CLOSE#1
50 OPEN "I",#1,"SCORE.DAT"
60 INPUT#1,N$,S
70 PRINT N$;" has";S
80 CLOSE
```

It prints:

```output
Smith, Jo has 42 
```

**Example: reading a file when you do not know how long it is.** `EOF` is checked before each read.

```basic
10 OPEN "O",#1,"LIST.DAT"
20 FOR I=1 TO 3:PRINT#1,I*10:NEXT
30 CLOSE
40 OPEN "I",#1,"LIST.DAT"
50 IF EOF(1) THEN CLOSE:PRINT "end of file":END
60 INPUT#1,A:PRINT A
70 GOTO 50
```

It prints:

```output
 10 
 20 
 30 
end of file
```

Things to know:

- **Close a file you have written.** Until then the data is not safe.
- BASIC closes files for you at the end of a program, on `STOP`, on a break or an error, and before `RUN`, `NEW`,
  `LOAD`, `SAVE`, `BYE` or a change to the program.
- Do not put two values on one line with `;` if you want to read them separately.
- A line longer than 118 characters is cut short, and quotes around a string are removed.
- `BLOAD` uses channel 1 and `BSAVE` uses channel 2, so they fail while that channel is open.

## Machine code

`POKE a,v` puts the byte `v` into memory at address `a`, and `PEEK(a)` reads it. Only the low 8 bits of `v` are kept.
Addresses run from 0 to 65535 (a negative address counts back from 65536). Addresses 62000 to 62207 are free for your
own routines.

- `CALL a` runs the routine at address `a`.
- `USR(a)` runs it and gives back a value.
- Both can pass a number to the routine: `CALL a,x` and `USR(a,x)`.

**Example: a routine that doubles a number.** The `DATA` line holds the machine code, which is poked into memory and
then called with 21.

```basic
10 DATA 143,254,175,159,126,191,213
20 FOR I=0 TO 6:READ B:POKE 62000+I,B:NEXT
30 PRINT "twice 21 is";USR(62000,21)
```

It prints:

```output
twice 21 is 42 
```

If you are writing routines:

| Topic | Rule |
|---|---|
| Entry | Called by SCRT with `P = 3` and `X = 2` |
| Return | `SEP R5` |
| Argument | In `RF`: -32768 to 65535, or 0 if none was given |
| Result | `RF`, read by `USR` as **signed** -32768 to 32767 |
| Keep | `R2` (pop what you push), `R4` to `R6`, `RE.0`. BASIC saves `R7` and `R1` itself |
| Memory | Leave BASIC's own RAM alone |
| Giving up | `LBR 8003h` returns to the prompt |

A routine cannot be stopped from the keyboard. Routines for the console, SD card, files and floating point are listed in
[`entry.inc`](../basic/entry.inc), and [`mlrt.asm`](../basic/t/mlrt.asm) is a worked example.

## When something goes wrong

BASIC stops and prints a message. Inside a program it adds the line number.

**Example: using an array element that does not exist.**

```basic
10 DIM A(2)
20 PRINT A(3)
```

It prints:

```output

?BAD SUBSCRIPT IN 20
```

| Message | What happened |
|---|---|
| `?SYNTAX ERROR` | BASIC did not understand the line. Check spelling, brackets and variable names |
| `?TYPE MISMATCH` | Text was used where a number is needed, or the other way round |
| `?ILLEGAL QUANTITY` | A value is outside the allowed range |
| `?OVERFLOW` | A result from `EXP` or `^` is too large |
| `?DIVISION BY ZERO` | Something was divided by 0 |
| `?UNDEFINED LINE` | A jump to a line that does not exist |
| `?RETURN WITHOUT GOSUB` | `RETURN` was reached without a `GOSUB` |
| `?NEXT WITHOUT FOR` | `NEXT` does not match a `FOR` |
| `?OUT OF DATA` | `READ` ran past the last `DATA` value |
| `?BAD SUBSCRIPT` | An array index is out of range |
| `?REDIM'D ARRAY` | The array already exists |
| `?OUT OF MEMORY` | The program or its arrays are too big, or things are nested too deeply |
| `?OUT OF STRING SPACE` | No room left for text. Empty a string you no longer need (`A$=""`) |
| `?STRING TOO LONG` | A string would be over 255 characters |
| `?FORMULA TOO COMPLEX` | A string expression has too many parts. Split it up |
| `?FILE NOT FOUND` | No file of that name |
| `?DISK FULL` | No room on the card |
| `?FILE ERROR nn` | 01 no card, 05 already open, 08 read past the end, 09 not open, 0C wrong kind of open |

## What is missing

- There is no `CONT`, `CHAIN`, `DEF FN` or `INKEY$`, and no folders on the card.
- The last digit of a very large or very small number can be wrong.
- So far this has only been run in the emulator. No hardware has been built.

---

For how BASIC is put together, see [internals.md](internals.md). The examples on this page are run by
[`basic/t/docs.js`](../basic/t/docs.js) every time BASIC is built.
