# BASIC for the mini-cookie (SE BASIC 4 port) - status

`basic.asm` is a RAM image that loads at 4000h through the monitor's `L` command and starts with `G 4000`.
`./build.sh` assembles it (asl) and runs the emulator tests (`t/`).

## Why it is a re-implementation and not a transcode
SE BASIC 4 is about 19K lines of Z80, built on the ZX Spectrum ROM design: a stack calculator, screen and
sound drivers, a preprocessor and a Z80-specific memory model. A line-by-line transcode would come out far
over the 25-30K you ruled out, and most of it (display, tape, sound) has no counterpart here. What is kept
from SE BASIC is the language (Microsoft style statements, `?` for PRINT, keywords tokenised on entry) and the
number format (40-bit extended Microsoft Binary Format), so numbers and later data files stay compatible. The
interpreter itself is new and small. If you would rather port specific SE BASIC routines (its string
functions, say), the tokenizer and expression evaluator are laid out to take them.

## Done and tested in the emulator (29 program cases, the FP tests and the hex load path)
- Direct mode and numbered lines, insert/replace/delete, `LIST [n[-m]]`, `NEW`, `RUN`, `BYE` (back to monitor)
- `PRINT` (`;` `,` 14-column zones, `?` shortcut), `LET`, `INPUT ["prompt";] var[,var]`, `IF .. THEN line|stmt`,
  `IF .. GOTO`, `GOTO`, `GOSUB`/`RETURN`, `FOR/TO/STEP/NEXT` (incl. `NEXT J,I`), `REM`, `END`, `STOP`, `POKE`
- Expressions: `+ - * / ^` (integer exponents), unary minus, comparisons, `AND OR NOT` (16-bit), `ABS INT SGN PEEK`
- 286 numeric variables: `A`-`Z` and `A0`-`A9` .. `Z9`
- Number conversion in both directions (`bfp.inc`): ATOF, FOUT (9 digits, fixed or E notation), ITOF, FTOI, FCMP, FINT
- Any key typed while a program is printing breaks it (`BREAK IN 10`); PUTC only notices the start bit, so
  the character itself is lost, same as the monitor's dump

## Size
Whole image 7349 bytes (4000-5CB4): number helpers 2080, tokenizer 300, editor 350, statements 1660,
expression evaluator 690, the rest I/O and errors. 0.8K is left in the 4000-5FFF window; after that the program area would have to start later, or the number helpers move to ROM.

## Memory map (BASIC owns chip A's upper area, the monitor's SD workspace is untouched)
| range | use |
|---|---|
| 4000-5FFF | code |
| 6000-A6FF | program text, records `[line hi][line lo][len][tokens..][00]`, end marker FF FF |
| A800-AD95 | variables |
| AE00-AFFF | control stack (GOSUB 5 bytes, FOR 17 bytes, type byte last) |
| B000-B49F | **ROM file layer**: two 512 byte buffers, state, channel blocks |
| B500-B5FF | expression stack (5 byte values) |
| B600-B7FF | CPU stack (top B7FF) |
| B800-B87F, B840-B88F | number work area, interpreter state |
| B900 / B980 | input line / tokenised line |
| BB00-BD7F | monitor SD buffer, FAT workspace, FP1/FP2 (shared with the FP ROM routines) |

## File commands (need the ROM with `fs.inc`, see ../FILESYSTEM.md)
`LOAD "NAME"` (replaces the program, takes any text file, LF or CRLF, lower case, tabs), `SAVE "NAME"` (plain text, CRLF),
`FILES`, `KILL "NAME"`, `BLOAD "NAME",addr`, `BSAVE "NAME",addr,len`. `LOAD`/`SAVE` add `.BAS` when no extension is given.
Errors print `?FILE NOT FOUND`, `?DISK FULL` or `?FILE ERROR nn`; every error closes both channels.
`LOAD` feeds each line through the same editor as typing, so a bad line stops the load with the usual message.

## Not done yet (in the order I would do them)
1. **Strings** (`A$`, `+`, `LEFT$ MID$ RIGHT$ LEN CHR$ ASC STR$ VAL`) and `DIM` arrays - the biggest missing piece
2. (done) file layer and LOAD / SAVE / FILES / KILL / BLOAD / BSAVE. Still missing: `OPEN/PRINT#/INPUT#` data files, `CHAIN`/`RUN "name"`, subdirectories
3. `SQR SIN COS ATN LOG EXP RND`, non-integer `^`, `DATA/READ/RESTORE`, `ON..GOTO`, `ELSE`, `CLS`, `TAB()`
4. Moving the number helpers and then the interpreter into the spare ROM; they are written to be relocatable
   except for the RAM addresses above

## Known limits
- A syntax error inside `INPUT` aborts the program instead of asking again
- A loop with no output cannot be broken with a key (break is noticed only while printing); reset is the way out
- 9-digit output of very large or very small numbers can be off in the last digit (repeated scaling by 10)
- Not run on hardware. The emulator models the serial timing and the memory map, but real SD cards, the
  ATtiny clock tolerance and the break-detect timing at your real baud rate cannot be confirmed without the board
