# BASIC for the mini-cookie (SE BASIC 4 port) - status

`basic.asm` is a RAM image at 8000h. The boot ROM loads it from the card as `BASIC.BIN`, or takes `basic.hex` over serial.
`./build.sh` assembles it (asl) and runs the emulator tests (`t/`).

## Why it is a re-implementation and not a transcode
SE BASIC 4 is about 19K lines of Z80, built on the ZX Spectrum ROM design: a stack calculator, screen and
sound drivers, a preprocessor and a Z80-specific memory model. A line-by-line transcode would come out far
over the 25-30K you ruled out, and most of it (display, tape, sound) has no counterpart here. What is kept
from SE BASIC is the language (Microsoft style statements, `?` for PRINT, keywords tokenised on entry) and the
number format (40-bit extended Microsoft Binary Format), so numbers and later data files stay compatible. The
interpreter itself is new and small. If you would rather port specific SE BASIC routines (its string
functions, say), the tokenizer and expression evaluator are laid out to take them.

## Done and tested in the emulator (`t/`)
- Direct mode and numbered lines, insert/replace/delete, `LIST [n[-m]]`, `NEW`, `RUN`, `BYE` (restart, as reset)
- `PRINT` (`;` `,` 14-column zones, `?` shortcut), `LET`, `INPUT ["prompt";] var[,var]`, `IF .. THEN line|stmt [ELSE line|stmt]`,
  `IF .. GOTO`, `ON n GOTO|GOSUB line,..`, `RUN "NAME"`, `GOTO`, `GOSUB`/`RETURN`, `FOR/TO/STEP/NEXT` (incl. `NEXT J,I`), `REM`, `END`, `STOP`, `POKE`
- Expressions: `+ - * / ^` (integer exponents), unary minus, comparisons, `AND OR NOT` (16-bit), `ABS INT SGN PEEK`
- 286 numeric variables: `A`-`Z` and `A0`-`A9` .. `Z9`
- Number conversion in both directions (`emulator/numlib.inc`): ATOF, FOUT (9 digits, fixed or E notation), ITOF, FTOI, FCMP, FINT
- Any key typed while a program is printing breaks it (`BREAK IN 10`); the serial routine only notices the start
  bit, so the character itself is lost. A key that arrives while nothing is being sent is missed: in a program that
  computes more than it prints, press again

## Size and layout
The image is 11212 bytes (8000-ABCB). It holds the entry table and the interpreter, with `trans.inc`. SCRT, the serial
console, the SD driver, the FAT16 file layer, floating point and the number library are in the boot ROM, reached through the jump
table at `0100` (`../osapi.inc`; names in `rom.inc`). Cold and warm start check the ROM's signature and version first.
`asl` stops the build if less than 4K is left for strings.

`BYE` restarts the machine as reset does: the boot ROM waits for ENTER and loads BASIC again. The ROM also passes BASIC
the baud constant in RE.0.

## Machine code
`entry.inc` lists fixed entry points at the bottom of the image (cold and warm start, console, SD, files,
floating point) and the registers to preserve. Addresses never move; new entries go at the end. `F230-F2FF` is not used
by the ROM or BASIC and is free for small routines (`BLOAD "NAME.BIN",62000`).

**There is no statement that calls machine code yet** (`CALL`/`USR` are planned: ../WORKPLAN.md, step 6 session 5), so a loaded routine cannot be started from BASIC. `t/entry.js`
enters one directly in the emulator. A routine returns with `LBR 8003h`. One that overwrites the image cannot come back:
reset and boot again.

Console: `CONOUT`, `CONIN`, `CONBRK`, `CONCLR` in `console.inc`, part of the ROM. A display and keyboard driver replaces that file.

## Memory map (all addresses are in ../memlayout.inc)
| range | use |
|---|---|
| 4000 up | program text, records `[line hi][line lo][len][tokens..][00]`, end marker FF FF |
| up to 79FF | arrays (numeric and string descriptors), growing down towards the program |
| 7A00-7F95 | numeric variables (7F96-7FFF spare) |
| 8000-C612 | image |
| C700-EAFF | strings, 9216 bytes (starts at the first page after the image) |
| EB00-EFFF | string descriptors, temporary string stack, string state, `VAL` buffer |
| F000-F22F | number work area, interpreter state, input buffers |
| F230-F2FF | free for machine code (`USERML`) |
| F300-F79F | **file layer**: two 512 byte buffers, state, channel blocks |
| F800-FA5F | SD buffer and workspace, FP1/FP2 |
| FB00-FCFF | control stack (GOSUB 5 bytes, FOR 17 bytes, type byte last) |
| FD00-FDFF | expression stack (5 byte values) |
| FE00-FFFF | CPU stack |

Program and arrays share 4000-79FF (14.8K), in bank 0 of chip B; BASIC selects bank 0 at cold and warm start.
If a line being entered needs space that arrays occupy, all variables and arrays are cleared and the line is stored.
Strings have their own space, so a large `DIM` no longer takes any from them (a string array's descriptors are in
the program window, its text is in the string heap).

## File commands (file layer: see ../FILESYSTEM.md)
`LOAD "NAME"` (replaces the program, takes any text file, LF or CRLF, lower case, tabs), `SAVE "NAME"` (plain text, CRLF),
`FILES`, `KILL "NAME"`, `BLOAD "NAME",addr`, `BSAVE "NAME",addr,len`. `LOAD`/`SAVE` add `.BAS` when no extension is given.
Errors print `?FILE NOT FOUND`, `?DISK FULL` or `?FILE ERROR nn`; every error closes both channels.
`LOAD` feeds each line through the same editor as typing, so a bad line stops the load with the usual message.

## SIN, COS, ATN, LOG, EXP and ^
`trans.inc`: each function reduces its argument and uses a short series. Angles are in radians; `LOG` is natural.
Against JavaScript's `Math` the values tested in `t/trans.js` agree to 3E-9 (large powers: 3E-8).
`SIN` and `COS` lose digits as the argument grows and give `?ILLEGAL QUANTITY` from 2^24. `LOG` of 0 or less is
`?ILLEGAL QUANTITY`; `EXP` or `^` past 1.7E38 is `?OVERFLOW`, and too small a result is 0.
`x^n` with whole `n` up to 255 either way multiplies, as before; anything else is `EXP(n*LOG(x))`. A negative `x`
needs a whole `n`. About 60k to 100k machine cycles a call (0.12 to 0.2 s at 4 MHz).
`+ - * /` still do not report overflow.

## RND, SQR, TAB, CLS
`RND(x)`: `x>0` gives the next number (0 to 1, never 0 or 1), `x=0` repeats the last, `x<0` starts a sequence chosen by
`x`. The generator is xorshift32. Every boot starts the same sequence, and `RUN` and `NEW` do not reset it.
`SQR(x)` is five Newton steps; squares of 1 to 150 come out exact in the tests. `TAB(n)` works only in `PRINT`,
counts columns from 0, takes 0-255 and does nothing if the cursor is already at or past `n`. `CLS` sends
`ESC[2J ESC[H`, so the terminal must understand ANSI; a display driver replaces `CONCLS` (in `basic.asm`).
Code is in `math.inc`; `t/math.js` tests all four.

## Strings
`A$`-`Z$` and `A0$`-`Z9$` (separate from the numeric names), up to 255 characters, `+`, all six comparisons,
`LEFT$ RIGHT$ MID$ LEN CHR$ ASC STR$ VAL`, `PRINT`, `LET` and `INPUT` (the whole line is the value, commas
included; surrounding quotes are removed). `STR$` keeps the leading space of a positive number. `MID$` is a
function only (no assignment to it). Errors: `?TYPE MISMATCH`, `?STRING TOO LONG`, `?OUT OF STRING SPACE`,
`?FORMULA TOO COMPLEX`. Code is in `strings.inc`; `t/strings.js` tests it. Each heap block carries a
back-pointer to its descriptor, so garbage collection is one pass.

## Arrays
`DIM A(n)` / `DIM A$(n,m)`, up to 4 dimensions, subscripts from 0; used without `DIM`, every dimension is 0-10.
Numbers take 5 bytes an element, strings 3 plus their text. `RUN` and `NEW` discard arrays. A `FOR` variable
cannot be an array element. Errors: `?BAD SUBSCRIPT`, `?REDIM'D ARRAY`, `?OUT OF MEMORY`. Code is in
`arrays.inc`; `t/arrays.js` tests it.

## ELSE, ON, RUN "name"
`ELSE` belongs to the nearest `IF` on the line that does not have one yet; a colon before it is optional. `IF` and
`ELSE` work within one line only. Put `DATA` on its own line: `DATA` items run to the next `:`, so an `ELSE` after one
is read as text. An `ELSE` with no `IF` skips the rest of the line.
`ON n GOTO|GOSUB a,b,..` truncates `n`. 0, or past the end of the list, goes on with the next statement; a negative
value or one over 255 is `?ILLEGAL QUANTITY`. `RETURN` comes back to what follows the list. Code is in `flow.inc`.
`RUN "NAME"` is `LOAD` then `RUN`, from the prompt or from a program. Variables, arrays and the GOSUB/FOR stack are
cleared. A missing file leaves the old program in place. The name must be a quoted literal. `t/flow.js` tests all
three.

## DATA, READ, RESTORE
`DATA` items are stored as typed. Strings may be quoted (needed for `,` or `:`) or bare, with surrounding
spaces trimmed; an empty numeric item reads as 0. `RESTORE` or `RESTORE line`. A bad item reports the `DATA`
line. Editing the program, `RUN` and `NEW` rewind. Code is in `data.inc`; `t/data.js` tests it.

## Not done yet (in the order I would do them)
1. (done) `DIM` arrays, numeric and string
2. (done) file layer and LOAD / SAVE / FILES / KILL / BLOAD / BSAVE. Still missing: `OPEN/PRINT#/INPUT#` data files, `CHAIN` (keeping variables), subdirectories
3. (done: `SIN COS ATN LOG EXP`, non-integer `^`, `ON..GOTO/GOSUB`, `ELSE`, `SQR RND CLS TAB()`, `DATA/READ/RESTORE`)
4. Moving the interpreter into ROM (about 3.4K is free now, so it would not all fit)

## Known limits
- Reading a string variable makes a temporary copy, so an expression needs that much free heap. With the heap
  completely full, free something first (`A0$=""`)
- A syntax error inside `INPUT` aborts the program instead of asking again
- A loop with no output cannot be broken with a key (break is noticed only while printing); reset is the way out
- 9-digit output of very large or very small numbers can be off in the last digit (repeated scaling by 10)
- Not run on hardware. The emulator models the serial timing and the memory map, but real SD cards, the
  ATtiny clock tolerance and the break-detect timing at your real baud rate cannot be confirmed without the board
