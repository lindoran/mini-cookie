; ============================================================================
;  basic.asm - BASIC for the mini-cookie 1802, v0 (RAM image at 8000, loaded by the boot ROM)
;
;  Language and number format follow SE BASIC 4 (Microsoft style, 40 bit floats in the
;  extended Microsoft Binary Format).  This is a new compact interpreter, not a line
;  by line transcode of the Z80 source (see ../doc/internals.md for why).
;
;    asl -L -cpu 1802 basic.asm ; p2bin basic.p basic.bin -l 0 ; p2hex basic.p basic.hex -F Intel
;    The boot ROM loads BASIC.BIN from the card, or basic.hex over serial
;
;  Memory (see ../doc/internals.md and ../memlayout.inc): program, arrays and numeric variables
;  4000-7FFF, image 8000-, string heap from the page after the image to EAFF, workspace
;  and stacks above.  Entry: 8000 cold start, 8003 warm start.  Console, SD, files, numbers
;  are in the boot ROM, reached through the jump table (../osapi.inc).
;
;  Registers: R2 stack/X, R3 PC, R4 R5 R6 SCRT, R7 = BASIC text pointer (never touched
;  by the console or FP routines), RE.0 = serial bit time, R1 = keys seen while sending.
;  Everything else is scratch across calls.
; ============================================================================
INIMAGE equ     1
        include "../defs.inc"
        include "../memlayout.inc"
        include "../osapi.inc"
        include "rom.inc"
        include "entry.inc"

NVARS   equ     26*11           ; A..Z, A0..A9 -> 286 variables, 5 bytes each
MAXDIM  equ     4

; tokens
T_END   equ     80h
T_FOR   equ     81h
T_NEXT  equ     82h
T_INPUT equ     83h
T_LET   equ     84h
T_IF    equ     85h
T_THEN  equ     86h
T_GOTO  equ     87h
T_GOSUB equ     88h
T_RETURN equ    89h
T_PRINT equ     8Ah
T_REM   equ     8Bh
T_STOP  equ     8Ch
T_LIST  equ     8Dh
T_RUN   equ     8Eh
T_NEW   equ     8Fh
T_POKE  equ     90h
T_BYE   equ     91h
T_TO    equ     92h
T_STEP  equ     93h
T_AND   equ     94h
T_OR    equ     95h
T_NOT   equ     96h
T_PEEK  equ     97h
T_ABS   equ     98h
T_INT   equ     99h
T_SGN   equ     9Ah
T_LOAD  equ     9Bh
T_SAVE  equ     9Ch
T_FILES equ     9Dh
T_KILL  equ     9Eh
T_BLOAD equ     9Fh
T_BSAVE equ     0A0h
T_LEFT  equ     0A1h            ; string functions: everything from here up
T_MID   equ     0A2h
T_RIGHT equ     0A3h
T_LEN   equ     0A4h
T_CHR   equ     0A5h
T_ASC   equ     0A6h
T_STR   equ     0A7h
T_VAL   equ     0A8h
T_DIM   equ     0A9h
T_DATA  equ     0AAh
T_READ  equ     0ABh
T_REST  equ     0ACh
T_RND   equ     0ADh            ; numeric functions again from here
T_SQR   equ     0AEh
T_TAB   equ     0AFh            ; only inside PRINT
T_CLS   equ     0B0h
T_ELSE  equ     0B1h
T_ON    equ     0B2h
T_SIN   equ     0B3h            ; SIN and up: one argument numeric functions
T_COS   equ     0B4h
T_ATN   equ     0B5h
T_LOG   equ     0B6h
T_EXP   equ     0B7h
T_EOF   equ     0B8h
T_OPEN  equ     0B9h
T_CLOSE equ     0BAh
T_CALL  equ     0BBh
T_USR   equ     0BCh
NTOK    equ     61

lw      macro   dst,addr
        ldp     r8,addr
        lda     r8
        phi     dst
        ldn     r8
        plo     dst
        endm
sw      macro   src,addr
        ldp     r8,addr
        ghi     src
        str     r8
        inc     r8
        glo     src
        str     r8
        endm

        org     BASORG
; ---- entry table: fixed addresses for BLOADed machine code (entry.inc).  Only ever append.
ent     macro   at,target
        if      $<>at
        error   "entry table moved"
        endif
        lbr     target
        endm
        ent     E_COLD,START
        ent     E_WARM,WARM
        ent     E_CONOUT,CONOUT
        ent     E_CONIN,CONIN
        ent     E_CONBRK,CONBRK
        ent     E_CONCLR,CONCLR
        ent     E_CONPUTS,CONPUTS
        ent     E_CONHEX2,CONHEX2
        ent     E_SDINIT,SDINIT
        ent     E_SDREAD,SDREAD
        ent     E_SDWRITE,SDWRITE
        ent     E_SDINC,SDINC
        ent     E_FSMOUNT,FSMOUNT
        ent     E_FSOPEN,FSOPEN
        ent     E_FSGETC,FSGETC
        ent     E_FSPUTC,FSPUTC
        ent     E_FSREAD,FSREAD
        ent     E_FSWRITE,FSWRITE
        ent     E_FSCLOSE,FSCLOSE
        ent     E_FSDELETE,FSDELETE
        ent     E_FSDIRFIRST,FSDIRFIRST
        ent     E_FSDIRNEXT,FSDIRNEXT
        ent     E_FSNAME,FSNAME
        ent     E_FADD,FADD
        ent     E_FSUB,FSUB
        ent     E_FMUL,FMUL
        ent     E_FDIV,FDIV

; ---- the ROM must have our interface version ------------------------------------------
;  Checked at cold and warm start, before anything in ROM is called.
romchk  macro
        ldp     r8,OSJT
        lda     r8
        xri     OSSIG1
        lbnz    OLDROM
        lda     r8
        xri     OSSIG2
        lbnz    OLDROM
        ldn     r8
        smi     OSVER
        lbnf    OLDROM
        endm

; Uses no SCRT, stack or ROM.  RE.0 = bit time, from whichever ROM started us.
OLDROM: ldp     r8,OLDMSG
OLD1:   lda     r8
        bz      OLD2
        include "../rom/conout.inc"
        br      OLD1
OLD2:   br      OLD2
OLDMSG: db      CR,LF,"BASIC.BIN NEEDS A NEWER BOOT ROM",CR,LF,0
        if      (OLD2>>8)<>(OLD1>>8)
        error   "ROM refusal loop crosses a page"
        endif

; ---- output ---------------------------------------------------------------------------
;  OUTC preserves everything except D, R8, R9 (FOUT relies on that).
OUTC:   plo     r8
        ldp     r9,OUTMODE
        ldn     r9
        lbnz    OALT
        glo     r8
        call    CONOUT
OCOL:   glo     r8
        xri     CR
        lbz     OC1
        glo     r8
        xri     LF
        lbz     OCX             ; LF leaves the column alone
        ldp     r8,COL
        ldn     r8
        adi     1
        str     r8
        rtn
OC1:    ldp     r8,COL
        ldi     0
        str     r8
OCX:    rtn
OALT:   xri     1
        lbz     OFILE
        ldp     r9,SLEN         ; mode 2: collect for STR$ (only R8, R9 may change)
        glo     r8
        stxd
        ldn     r9
        adi     SBUF&0FFh
        plo     r8
        ldi     SBUF>>8
        phi     r8
        irx
        ldx
        str     r8
        ldn     r9
        adi     1
        str     r9
        rtn
OFILE:  ldp     r9,OUTCH        ; the character goes to a file
        ldn     r9
        plo     r9
        glo     r8
        call    FSOUTC          ; keeps what callers hold, and R8
        lbz     OCOL            ; count the column, for PRINT# zones and TAB
        plo     r8
        ldp     r9,FERRV        ; remember the first error
        ldn     r9
        lbnz    OCX
        glo     r8
        str     r9
        rtn

NEWLN:  ldi     CR
        call    OUTC
        ldi     LF
        lbr     OUTC
PUTOK:  ldp     r8,COL
        ldn     r8
        lbz     PK1
        call    NEWLN
PK1:    call    CONPUTS
        db      "OK",CR,LF,0
        ldp     r8,COL
        ldi     0
        str     r8
        rtn

; PRTW: print the unsigned 16 bit value in RF
PRTW:   ldp     ra,N32
        ldi     0
        str     ra
        inc     ra
        str     ra
        inc     ra
        ghi     rf
        str     ra
        inc     ra
        glo     rf
        str     ra
PRTN:   ldi     0
        plo     rb              ; digit count
PW1:    call    DIV10
        adi     '0'
        stxd
        inc     rb
        ldp     ra,N32
        ldn     ra
        inc     ra
        str     rsp
        ldn     ra
        or
        inc     ra
        str     rsp
        ldn     ra
        or
        inc     ra
        str     rsp
        ldn     ra
        or
        lbnz    PW1
PW2:    irx
        ldx
        call    OUTC
        dec     rb
        glo     rb
        lbnz    PW2
        rtn

; ---- errors ----------------------------------------------------------------------------
SYNERR: call    CONPUTS
        db      CR,LF,"?SYNTAX ERROR",0
        lbr     ERRTAIL
ILLQ:   call    CONPUTS
        db      CR,LF,"?ILLEGAL QUANTITY",0
        lbr     ERRTAIL
UNDEF:  call    CONPUTS
        db      CR,LF,"?UNDEFINED LINE",0
        lbr     ERRTAIL
RETERR: call    CONPUTS
        db      CR,LF,"?RETURN WITHOUT GOSUB",0
        lbr     ERRTAIL
NXERR:  call    CONPUTS
        db      CR,LF,"?NEXT WITHOUT FOR",0
        lbr     ERRTAIL
OVERR:  call    CONPUTS
        db      CR,LF,"?OVERFLOW",0
        lbr     ERRTAIL
DIVZ:   call    CONPUTS
        db      CR,LF,"?DIVISION BY ZERO",0
        lbr     ERRTAIL
OMERR:  call    CONPUTS
        db      CR,LF,"?OUT OF MEMORY",0
        lbr     ERRTAIL
BREAK:  call    CONPUTS
        db      CR,LF,"BREAK",0
ERRTAIL: ldp    r8,OUTMODE      ; an error inside PRINT#: back to the console
        ldi     0
        str     r8
        call    CLOSEALL
        lw      ra,CURL
        ghi     ra
        lbnz    ET1
        glo     ra
        lbz     ET2
ET1:    call    CONPUTS
        db      " IN ",0
        lw      ra,CURL
        lda     ra
        phi     rf
        ldn     ra
        plo     rf
        call    PRTW
ET2:    call    CONPUTS
        db      CR,LF,0
        ldp     r8,COL
        ldi     0
        str     r8
        lbr     MAIN

; ---- small helpers -----------------------------------------------------------------------
SKIP:   ldn     r7              ; skip spaces; D = the next character
        xri     ' '
        lbnz    SK1
        inc     r7
        lbr     SKIP
SK1:    ldn     r7
        rtn

EXPCH:  plo     rc              ; D = character that must come next
        call    SKIP
        str     rsp
        glo     rc
        xor
        lbnz    SYNERR
        inc     r7
        rtn

; PARSEW: R7 at digits -> RF (0..63999), R7 advanced
PARSEW: ldi     0
        phi     rf
        plo     rf
PWL:    ldn     r7
        smi     '0'
        lbnf    PWX
        smi     10
        lbdf    PWX
        adi     10
        plo     rd
        ghi     rf
        smi     19h
        lbdf    ILLQ
        ghi     rf
        phi     ra
        glo     rf
        plo     ra
        glo     ra
        shl
        plo     ra
        ghi     ra
        shlc
        phi     ra
        glo     ra
        shl
        plo     ra
        ghi     ra
        shlc
        phi     ra
        glo     rf
        str     rsp
        glo     ra
        add
        plo     ra
        ghi     rf
        str     rsp
        ghi     ra
        adc
        phi     ra
        glo     ra
        shl
        plo     ra
        ghi     ra
        shlc
        phi     ra
        glo     rd
        str     rsp
        glo     ra
        add
        plo     rf
        ghi     ra
        adci    0
        phi     rf
        inc     r7
        lbr     PWL
PWX:    rtn

; GETVAR: R7 at a variable name (letter [digit]) -> RF = address of its 5 bytes
GETVAR: call    GETNAME         ; RF = address of a variable or array element
        call    SKIP
        xri     '('
        lbz     ARRREF
        rtn
GETNAME: call   SKIP
        smi     'A'
        lbnf    SYNERR
        smi     26
        lbdf    SYNERR
        adi     26
        plo     rc
        inc     r7
        ldn     r7
        smi     '0'
        lbnf    GV0
        smi     10
        lbdf    GV0
        adi     11
        inc     r7
        lbr     GV1
GV0:    ldi     0
GV1:    plo     rd
        ldi     0
        phi     rf
        plo     rf
GVL:    glo     rc
        lbz     GVD
        glo     rf
        adi     11
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        dec     rc
        lbr     GVL
GVD:    glo     rd
        str     rsp
        glo     rf
        add
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        ldn     r7
        xri     '$'
        lbnz    GVNUM
        inc     r7
        call    SETSTR
        ghi     rf              ; RF = SVARS + index*3
        phi     ra
        glo     rf
        plo     ra
        glo     rf
        shl
        plo     rf
        ghi     rf
        shlc
        phi     rf
        glo     ra
        str     rsp
        glo     rf
        add
        plo     rf
        ghi     ra
        str     rsp
        ghi     rf
        adc
        adi     SVARS>>8
        phi     rf
        rtn
GVNUM:  call    SETNUM
        ghi     rf
        phi     ra
        glo     rf
        plo     ra
        glo     ra
        shl
        plo     ra
        ghi     ra
        shlc
        phi     ra
        glo     ra
        shl
        plo     ra
        ghi     ra
        shlc
        phi     ra
        glo     rf
        str     rsp
        glo     ra
        add
        plo     rf
        ghi     rf
        str     rsp
        ghi     ra
        adc
        phi     rf
        glo     rf
        adi     VARS&0FFh
        plo     rf
        ghi     rf
        adci    VARS>>8
        phi     rf
        rtn

; CMPM: compare RF with the word at (R8): D = 0 equal, 1 RF < M, 2 RF > M
CMPM:   ldn     r8
        str     rsp
        ghi     rf
        sm
        lbnz    CMX
        inc     r8
        ldn     r8
        str     rsp
        glo     rf
        sm
        lbz     CME
CMX:    lbnf    CML
        ldi     2
        rtn
CML:    ldi     1
        rtn
CME:    ldi     0
        rtn

; memory moves: RA = source, RB = destination, RC = count
MEMDN:  ghi     rc
        lbnz    MD2
        glo     rc
        lbz     MDX
MD2:    lda     ra
        str     rb
        inc     rb
        dec     rc
        lbr     MEMDN
MDX:    rtn
; MEMUP: RA = source end, RB = destination end (both exclusive), RC = count; copies backwards
MEMUP:  ghi     rc
        lbnz    MU2
        glo     rc
        lbz     MUX
MU2:    dec     ra
        dec     rb
        ldn     ra
        str     rb
        dec     rc
        lbr     MEMUP
MUX:    rtn

; FINDLN: RF = line number.  D = 0: RA = its record.  D = 1: RA = where it would go.
FINDLN: ldp     ra,PROG
FL1:    ldn     ra
        xri     0FFh
        lbz     FLGT
        ghi     rf
        str     rsp
        ldn     ra
        sm
        lbnz    FL2
        inc     ra
        glo     rf
        str     rsp
        ldn     ra
        sm
        dec     ra
        lbz     FLEQ
FL2:    lbdf    FLGT            ; record > target: insert point
        inc     ra              ; record < target: next record
        inc     ra
        ldn     ra
        plo     rc
        dec     ra
        dec     ra
        ldi     0
        phi     rc
        glo     ra
        str     rsp
        glo     rc
        add
        plo     ra
        ghi     ra
        adci    0
        phi     ra
        lbr     FL1
FLEQ:   ldi     0
        rtn
FLGT:   ldi     1
        rtn

; ---- line input --------------------------------------------------------------------------
GETLINE: ldp    ra,LNLEN
        ldi     0
        str     ra
GL1:    call    CONIN
        plo     r8
        xri     CR
        lbz     GLCR
        glo     r8
        xri     LF
        lbz     GL1
        glo     r8
        xri     8
        lbz     GLBS
        glo     r8
        xri     7Fh
        lbz     GLBS
        glo     r8
        xri     ESC
        lbz     GLESC
        glo     r8
        xri     3
        lbz     GLESC
        glo     r8
        smi     ' '
        lbnf    GL1
        ldp     ra,LNLEN
        ldn     ra
        smi     118
        lbdf    GL1
        ldn     ra
        adi     IBUF&0FFh
        plo     rb
        ldi     IBUF>>8
        phi     rb
        glo     r8
        str     rb
        ldn     ra
        adi     1
        str     ra
        glo     r8
        call    OUTC
        lbr     GL1
GLBS:   ldp     ra,LNLEN
        ldn     ra
        lbz     GL1
        smi     1
        str     ra
        ldi     8
        call    OUTC
        ldi     ' '
        call    OUTC
        ldi     8
        call    OUTC
        lbr     GL1
GLESC:  ldp     ra,LNLEN
        ldi     0
        str     ra
GLCR:   ldp     ra,LNLEN
        ldn     ra
        adi     IBUF&0FFh
        plo     rb
        ldi     IBUF>>8
        phi     rb
        ldi     0
        str     rb
        lbr     NEWLN

; ---- tokenizer: RA = source text (0 terminated), RB = destination -----------------------------
TOKENIZE:
TZ0:    ldn     ra
        lbz     TZEND
        plo     r8
        xri     '"'
        lbz     TZQ
        glo     r8
        xri     '?'
        lbz     TZPR
        glo     r8
        smi     'a'
        lbnf    TZ1
        smi     26
        lbdf    TZ1
        glo     r8
        xri     20h
        plo     r8
TZ1:    glo     r8
        smi     'A'
        lbnf    TZPL
        smi     26
        lbdf    TZPL
        lbr     TZKW
TZPL:   ldn     ra              ; (the keyword scan leaves R8 holding whatever it compared last)
        plo     r8
        smi     'a'
        lbnf    TZP1
        smi     26
        lbdf    TZP1
        glo     r8
        xri     20h
        plo     r8
TZP1:   glo     r8
        str     rb
        inc     rb
        inc     ra
        lbr     TZ0
TZPR:   ldi     T_PRINT
        str     rb
        inc     rb
        inc     ra
        lbr     TZ0
TZQ:    ldi     '"'
        str     rb
        inc     rb
        inc     ra
TZQ1:   ldn     ra
        lbz     TZEND
        str     rb
        inc     rb
        inc     ra
        xri     '"'
        lbnz    TZQ1
        lbr     TZ0
TZKW:   ldp     rf,KWTAB
        ldi     T_END
        plo     rd
TZK1:   ldn     rf
        lbz     TZPL
        ghi     ra
        phi     rc
        glo     ra
        plo     rc
TZK2:   lda     rf
        plo     r9
        ldn     rc
        plo     r8
        smi     'a'
        lbnf    TZK3
        smi     26
        lbdf    TZK3
        glo     r8
        xri     20h
        plo     r8
TZK3:   glo     r9
        ani     7Fh
        str     rsp
        glo     r8
        xor
        lbnz    TZKN
        glo     r9
        shl
        lbdf    TZKM
        inc     rc
        lbr     TZK2
TZKN:   glo     r9
        shl
        lbdf    TZKN2
TZKN1:  lda     rf
        shl
        lbnf    TZKN1
TZKN2:  inc     rd
        lbr     TZK1
TZKM:   inc     rc
        ghi     rc
        phi     ra
        glo     rc
        plo     ra
        glo     rd
        str     rb
        inc     rb
        xri     T_REM
        lbz     TZR
        glo     rd
        xri     T_DATA
        lbnz    TZ0
TZD:    ldn     ra              ; DATA items are kept as typed, up to a ':' outside quotes
        lbz     TZEND
        str     rb
        inc     rb
        inc     ra
        xri     ':'
        lbz     TZ0
        dec     ra
        lda     ra
        xri     '"'
        lbnz    TZD
TZDQ:   ldn     ra
        lbz     TZEND
        str     rb
        inc     rb
        inc     ra
        xri     '"'
        lbnz    TZDQ
        lbr     TZD
TZR:    lda     ra
        str     rb
        inc     rb
        lbnz    TZR
        rtn
TZEND:  ldi     0
        str     rb
        rtn

KWTAB:  db      "EN",'D'+80h
        db      "FO",'R'+80h
        db      "NEX",'T'+80h
        db      "INPU",'T'+80h
        db      "LE",'T'+80h
        db      "I",'F'+80h
        db      "THE",'N'+80h
        db      "GOT",'O'+80h
        db      "GOSU",'B'+80h
        db      "RETUR",'N'+80h
        db      "PRIN",'T'+80h
        db      "RE",'M'+80h
        db      "STO",'P'+80h
        db      "LIS",'T'+80h
        db      "RU",'N'+80h
        db      "NE",'W'+80h
        db      "POK",'E'+80h
        db      "BY",'E'+80h
        db      "T",'O'+80h
        db      "STE",'P'+80h
        db      "AN",'D'+80h
        db      "O",'R'+80h
        db      "NO",'T'+80h
        db      "PEE",'K'+80h
        db      "AB",'S'+80h
        db      "IN",'T'+80h
        db      "SG",'N'+80h
        db      "LOA",'D'+80h
        db      "SAV",'E'+80h
        db      "FILE",'S'+80h
        db      "KIL",'L'+80h
        db      "BLOA",'D'+80h
        db      "BSAV",'E'+80h
        db      "LEFT",'$'+80h
        db      "MID",'$'+80h
        db      "RIGHT",'$'+80h
        db      "LE",'N'+80h
        db      "CHR",'$'+80h
        db      "AS",'C'+80h
        db      "STR",'$'+80h
        db      "VA",'L'+80h
        db      "DI",'M'+80h
        db      "DAT",'A'+80h
        db      "REA",'D'+80h
        db      "RESTOR",'E'+80h
        db      "RN",'D'+80h
        db      "SQ",'R'+80h
        db      "TA",'B'+80h
        db      "CL",'S'+80h
        db      "ELS",'E'+80h
        db      "O",'N'+80h
        db      "SI",'N'+80h
        db      "CO",'S'+80h
        db      "AT",'N'+80h
        db      "LO",'G'+80h
        db      "EX",'P'+80h
        db      "EO",'F'+80h
        db      "OPE",'N'+80h
        db      "CLOS",'E'+80h
        db      "CAL",'L'+80h
        db      "US",'R'+80h
        db      0

; PRKW: print keyword number RC.0
PRKW:   ldp     rf,KWTAB
PRK1:   glo     rc
        lbz     PRK3
PRK2:   lda     rf
        shl
        lbnf    PRK2
        dec     rc
        lbr     PRK1
PRK3:   lda     rf
        plo     rd
        ani     7Fh
        call    OUTC
        glo     rd
        shl
        lbnf    PRK3
        rtn

; ---- start / main loop ---------------------------------------------------------------------
NEWP:   ldp     ra,PROG
        ldi     0FFh
        str     ra
        inc     ra
        str     ra
        ldp     rf,PROG
        sw      rf,PEND
        ; fall into CLEARV via RUNINIT
RUNINIT: ldp    rf,CSTK
        sw      rf,CSP
        ldp     rf,ESTK
        sw      rf,ESPV
        call    CLEARV
        call    DRESET
        lbr     CONCLR
; CLEARV: all numbers, strings and arrays to nothing
CLEARV: ldp     ra,VARS
        ldi     (NVARS*5)>>8
        phi     rc
        ldi     (NVARS*5)&0FFh
        plo     rc
CV1:    ldi     0
        str     ra
        inc     ra
        dec     rc
        ghi     rc
        lbnz    CV1
        glo     rc
        lbnz    CV1
        ldp     ra,SVARS
        ldi     (NVARS*3)>>8
        phi     rc
        ldi     (NVARS*3)&0FFh
        plo     rc
CV2:    ldi     0
        str     ra
        inc     ra
        dec     rc
        ghi     rc
        lbnz    CV2
        glo     rc
        lbnz    CV2
        ldp     rf,HEAP
        sw      rf,FRE
        ldp     rf,TSTK
        sw      rf,TSP
        ldp     rf,ARYTOP
        sw      rf,ARYBOT
        rtn

; BANK0: the program window shows bank 0 of chip B
BANK0:  sex     rsp
        ldi     0
        str     rsp
        out     5
        dec     rsp
        rtn

START:
        romchk
        ldp     rsp,STKTOP
        sex     rsp
        call    BANK0
        ldp     rcall,OS_SCALL
        ldp     rret,OS_SRET
        ldp     r8,COL          ; (ldp uses D: load the zero after it)
        ldi     0
        str     r8
        ldp     r8,OUTMODE      ; console
        ldi     0
        str     r8
        ldp     r8,SDTYPE       ; card and file system state: start from nothing
        ldi     0
        str     r8
        ldp     r8,FS_MAG
        ldi     0
        str     r8
        ldp     ra,RNDSEED        ; RND starts the same way after every boot
        ldi     092h
        str     ra
        inc     ra
        ldi     0D6h
        str     ra
        inc     ra
        ldi     08Ch
        str     ra
        inc     ra
        ldi     0A2h
        str     ra
        ldp     ra,NUMOUT       ; where FOUT prints
        ldi     0C0h            ; LBR
        str     ra
        inc     ra
        ldi     OUTC>>8
        str     ra
        inc     ra
        ldi     OUTC&0FFh
        str     ra
        call    NEWP
        call    CONPUTS
        db      CR,LF,"MINI-COOKIE BASIC",CR,LF,"OK",CR,LF,0
        lbr     MAIN0

; warm start: program and variables are kept, open files are closed
WARM:
        romchk
        ldp     rsp,STKTOP
        sex     rsp
        call    BANK0
        ldp     rcall,OS_SCALL
        ldp     rret,OS_SRET
        ldp     r8,OUTMODE
        ldi     0
        str     r8
        call    CLOSEALL
        call    CONCLR
        lbr     MAIN

MAIN:   ldp     rsp,STKTOP
        sex     rsp
        ldp     r8,COL
        ldn     r8
        lbz     MAIN0
        call    NEWLN
MAIN0:  ldp     rf,ESTK
        sw      rf,ESPV
        ldp     r8,CURL
        ldi     0
        str     r8
        inc     r8
        str     r8
        call    GETLINE
        ldp     r7,IBUF
        call    SKIP
        lbz     MAIN0
        smi     '0'
        lbnf    IMMED
        smi     10
        lbdf    IMMED
        call    CLSDATA         ; a changed program: data files are closed
        call    ENTER
        lbr     MAIN0
IMMED:  ldp     ra,IBUF
        ldp     rb,TBUF
        call    TOKENIZE
        ldp     r7,TBUF
        lbr     XSTMT

; ---- program editing ------------------------------------------------------------------------
ENTER:  call    DRESET          ; editing moves DATA lines
        call    PARSEW
        sw      rf,LINENO
        call    SKIP
        ghi     r7
        phi     ra
        glo     r7
        plo     ra
        ldp     rb,TBUF
        call    TOKENIZE
        lw      rf,LINENO
        call    FINDLN
        lbnz    ED1
        ldp     r8,LENV         ; delete the old record
        inc     ra
        inc     ra
        ldn     ra
        dec     ra
        dec     ra
        str     r8
        ghi     ra
        phi     rb
        glo     ra
        plo     rb
        ldn     r8
        str     rsp
        glo     ra
        add
        plo     ra
        ghi     ra
        adci    0
        phi     ra
        lw      rd,PEND
        glo     rd
        adi     2
        plo     rd
        ghi     rd
        adci    0
        phi     rd
        glo     ra
        str     rsp
        glo     rd
        sm
        plo     rc
        ghi     ra
        str     rsp
        ghi     rd
        smb
        phi     rc
        call    MEMDN
        ldp     r8,LENV
        ldn     r8
        plo     rc
        lw      rd,PEND
        glo     rc
        str     rsp
        glo     rd
        sm
        plo     rd
        ghi     rd
        smbi    0
        phi     rd
        sw      rd,PEND
ED1:    ldp     ra,TBUF
        ldn     ra
        lbz     EDRET
        ldi     0
        plo     rd
EDL:    lda     ra
        lbz     EDLX
        inc     rd
        lbr     EDL
EDLX:   ldp     r8,LENV
        glo     rd
        adi     4
        str     r8
        lw      rf,PEND         ; RF = new end of program
        glo     rf
        adi     2
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        ldp     r8,LENV         ; (lw used R8)
        ldn     r8
        str     rsp
        glo     rf
        add
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        lw      ra,ARYBOT       ; still clear of the arrays?
        glo     rf
        str     rsp
        glo     ra
        sm
        ghi     rf
        str     rsp
        ghi     ra
        smb
        lbdf    EDFIT
        ghi     ra              ; no: if there are arrays, clear the variables
        xri     ARYTOP>>8
        lbnz    EDCLR
        glo     ra
        lbz     EDFIT
EDCLR:  call    CLEARV
EDFIT:  lw      rf,LINENO
        call    FINDLN
        sw      ra,TMPW         ; insert position
        ldp     r8,LENV
        ldn     r8
        plo     rc
        ldi     0
        phi     rc
        lw      rb,PEND
        glo     rb
        adi     2
        plo     rb
        ghi     rb
        adci    0
        phi     rb              ; rb = old end (exclusive)
        ghi     rb
        phi     rf
        glo     rb
        plo     rf
        glo     rc
        str     rsp
        glo     rf
        add
        plo     rf
        ghi     rf
        adci    0
        phi     rf              ; rf = new end
        ghi     rf
        smi     ARYTOP>>8
        lbdf    OMERR
        glo     ra
        str     rsp
        glo     rb
        sm
        plo     rd
        ghi     ra
        str     rsp
        ghi     rb
        smb
        phi     rd              ; rd = bytes to move
        ghi     rb
        phi     ra
        glo     rb
        plo     ra              ; ra = old end
        ghi     rf
        phi     rb
        glo     rf
        plo     rb              ; rb = new end
        ghi     rd
        phi     rc
        glo     rd
        plo     rc
        call    MEMUP
        lw      ra,TMPW
        ldp     r8,LINENO
        lda     r8
        str     ra
        inc     ra
        ldn     r8
        str     ra
        inc     ra
        ldp     r8,LENV
        ldn     r8
        str     ra
        inc     ra
        ldp     rb,TBUF
EDC:    lda     rb
        str     ra
        inc     ra
        lbnz    EDC
        lw      rd,PEND
        ldp     r8,LENV
        ldn     r8
        str     rsp
        glo     rd
        add
        plo     rd
        ghi     rd
        adci    0
        phi     rd
        sw      rd,PEND
EDRET:  rtn

; ---- statement execution -------------------------------------------------------------------------
XNEXT:  call    SKIP
        lbz     XEOL
        xri     ':'
        lbz     XN1
        ldn     r7
        xri     T_ELSE          ; end of a THEN part: skip the rest of the line
        lbz     DOREM
        lbr     SYNERR
XN1:    inc     r7
XSTMT:  ldp     r8,TSP+1        ; no temporaries survive a statement
        ldi     TSTK&0FFh
        str     r8
        call    SKIP
        lbz     XEOL
        xri     ':'
        lbz     XCOL
        ldn     r7
        smi     80h
        lbdf    XTOK
        lbr     DOLET
XCOL:   inc     r7
        lbr     XSTMT
XTOK:   smi     NTOK
        lbdf    SYNERR
        adi     NTOK
        shl
        adi     DTAB&0FFh
        plo     rf
        ldi     DTAB>>8
        adci    0
        phi     rf
        ldp     ra,TRAMP
        ldi     0C0h
        str     ra
        inc     ra
        lda     rf
        str     ra
        inc     ra
        ldn     rf
        str     ra
        inc     r7
        lbr     TRAMP
XEOL:   lw      ra,CURL
        ghi     ra
        lbnz    XE1
        glo     ra
        lbz     XDONE
XE1:    call    CONBRK          ; any key pressed while printing breaks (the key is lost)
        lbnz    BREAK
XE2:    lw      ra,CURL
        inc     ra
        inc     ra
        ldn     ra
        plo     rc
        dec     ra
        dec     ra
        ldi     0
        phi     rc
        glo     ra
        str     rsp
        glo     rc
        add
        plo     ra
        ghi     ra
        adci    0
        phi     ra
        ldn     ra
        xri     0FFh
        lbz     XDONE
        sw      ra,CURL
        glo     ra
        adi     3
        plo     r7
        ghi     ra
        adci    0
        phi     r7
        lbr     XSTMT
XDONE:  lw      ra,CURL         ; a program that ends closes its files
        ghi     ra
        lbnz    XD1
        glo     ra
        lbz     XD2
XD1:    call    CLSDATA
XD2:    call    PUTOK
        lbr     MAIN

DTAB:   dw      XDONE,DOFOR,DONEXT,DOINPUT,DOLET,DOIF,SYNERR,DOGOTO,DOGOSUB,DORET
        dw      DOPRINT,DOREM,DOSTOP,DOLIST,DORUN,DONEW,DOPOKE,DOBYE,SYNERR,SYNERR
        dw      SYNERR,SYNERR,SYNERR,SYNERR,SYNERR,SYNERR,SYNERR
        dw      DOLOAD,DOSAVE,DOFILES,DOKILL,DOBLOAD,DOBSAVE
        dw      SYNERR,SYNERR,SYNERR,SYNERR,SYNERR,SYNERR,SYNERR,SYNERR,DODIM
        dw      DODATA,DOREAD,DOREST
        dw      SYNERR,SYNERR,SYNERR,DOCLS,DOREM,DOON     ; ELSE reached in line: skip the rest
        dw      SYNERR,SYNERR,SYNERR,SYNERR,SYNERR
        dw      SYNERR,DOOPEN,DOCLOSE,DOCALL,SYNERR

; CLS: ANSI erase screen and cursor home.  A display driver replaces CONCLS.
DOCLS:  call    CONCLS
        ldp     r8,COL
        ldi     0
        str     r8
        lbr     XNEXT
CONCLS: call    CONPUTS
        db      ESC,"[2J",ESC,"[H",0
        rtn

; BYE: restart the machine, as the reset button would (the ROM takes over)
DOBYE:  call    CLOSEALL
        call    SYNC            ; let the rest of the Enter key go by
        ldi     0
        phi     r0
        plo     r0
        sex     r0
        sep     r0              ; P = X = R(0) = 0, as after reset; 0000 is DIS 00
DONEW:  call    CLSDATA
        call    NEWP
        lbr     MAIN
DOSTOP: lbr     BREAK
DOREM:  ldn     r7
        lbz     XSTMT
        inc     r7
        lbr     DOREM

DORUN:  call    SKIP
        xri     '"'
        lbnz    RUN1
        call    LOADF           ; RUN "name": replace the program, then run it
RUN1:   call    CLSDATA
        call    RUNINIT
        ldp     ra,PROG
        ldn     ra
        xri     0FFh
        lbz     XDONE
        sw      ra,CURL
        glo     ra
        adi     3
        plo     r7
        ghi     ra
        adci    0
        phi     r7
        lbr     XSTMT

DOLET:  call    GETVAR
        sw      rf,VADR
        call    KEEPTY
        ldi     '='
        call    EXPCH
        ldp     r8,LTYPE
        ldn     r8
        lbz     LETN
        call    EVAL
        call    NEEDSTR
        call    SASSIGN
        lbr     XNEXT
LETN:   call    EEXPR
        lw      rf,VADR
        call    F1ST
        lbr     XNEXT

DOPOKE: call    EEXPR
        call    FTOI
        lbnz    ILLQ
        sw      rf,PKADR
        ldi     ','
        call    EXPCH
        call    EEXPR
        call    FTOI
        lbnz    ILLQ
        glo     rf
        plo     rc
        lw      ra,PKADR
        glo     rc
        str     ra
        lbr     XNEXT

DOGOTO: call    SKIP
        smi     '0'
        lbnf    SYNERR
        smi     10
        lbdf    SYNERR
        call    PARSEW
GOTOLN: call    FINDLN
        lbnz    UNDEF
        sw      ra,CURL
        glo     ra
        adi     3
        plo     r7
        ghi     ra
        adci    0
        phi     r7
        lbr     XSTMT

DOGOSUB: call   SKIP
        smi     '0'
        lbnf    SYNERR
        smi     10
        lbdf    SYNERR
        call    PARSEW
; GOSUBLN: push a return to R7, then go to line RF
GOSUBLN: sw     rf,TMPW
        lw      rf,CSP
        ghi     rf
        smi     (CSTK>>8)+2
        lbdf    OMERR
        lw      ra,CURL
        ghi     ra
        str     rf
        inc     rf
        glo     ra
        str     rf
        inc     rf
        ghi     r7
        str     rf
        inc     rf
        glo     r7
        str     rf
        inc     rf
        ldi     1
        str     rf
        inc     rf
        sw      rf,CSP
        lw      rf,TMPW
        lbr     GOTOLN

DORET:  lw      rf,CSP
DR1:    ghi     rf
        xri     CSTK>>8
        lbnz    DR2
        glo     rf
        lbz     RETERR
DR2:    dec     rf
        ldn     rf
        xri     1
        lbz     DR3
        glo     rf              ; a FOR entry on top of the GOSUB: discard it (17 bytes)
        smi     16
        plo     rf
        ghi     rf
        smbi    0
        phi     rf
        lbr     DR1
DR3:    glo     rf              ; rf = type byte; entry starts 4 bytes before
        smi     4
        plo     rf
        ghi     rf
        smbi    0
        phi     rf
        sw      rf,CSP          ; pop
        lda     rf
        phi     ra
        lda     rf
        plo     ra
        sw      ra,CURL
        lda     rf
        phi     r7
        ldn     rf
        plo     r7
        lbr     XNEXT

DOIF:   call    EEXPR
        ldp     ra,FP1
        ldn     ra
        lbz     IFF
        call    SKIP
        xri     T_THEN
        lbz     IFT
        ldn     r7
        xri     T_GOTO
        lbnz    SYNERR
        inc     r7
        lbr     DOGOTO
IFT:    inc     r7
IFT1:   call    SKIP
        smi     '0'
        lbnf    XSTMT
        smi     10
        lbdf    XSTMT
        lbr     DOGOTO
; false: find the ELSE that belongs to this IF (each IF passed on the way takes one ELSE)
IFF:    ldi     0
        plo     rc
IFS:    ldn     r7
        lbz     XSTMT           ; end of line: no ELSE
        lda     r7
        plo     rd
        xri     '"'
        lbz     IFQ
        glo     rd
        xri     T_REM
        lbz     DOREM
        glo     rd
        xri     T_IF
        lbnz    IFS1
        inc     rc
        lbr     IFS
IFS1:   glo     rd
        xri     T_ELSE
        lbnz    IFS
        glo     rc
        lbz     IFT1            ; ours: a line number or statements follow, as after THEN
        dec     rc
        lbr     IFS
IFQ:    ldn     r7
        lbz     XSTMT
        lda     r7
        xri     '"'
        lbnz    IFQ
        lbr     IFS

DOFOR:  call    GETNAME
        call    NEEDNUM
        sw      rf,VADR
        ldi     '='
        call    EXPCH
        call    EEXPR
        lw      rf,VADR
        call    F1ST
        ldi     T_TO
        call    EXPCH
        call    EEXPR
        ldp     rf,LIMF
        call    F1ST
        call    SKIP
        xri     T_STEP
        lbnz    FS1
        inc     r7
        call    EEXPR
        lbr     FS2
FS1:    ldp     rf,CONE
        call    F1LD
FS2:    ldp     rf,STEPF
        call    F1ST
        lw      rf,CSP
        ghi     rf
        smi     (CSTK>>8)+2
        lbdf    OMERR
        lw      ra,VADR
        ghi     ra
        str     rf
        inc     rf
        glo     ra
        str     rf
        inc     rf
        ghi     rf
        phi     rb
        glo     rf
        plo     rb
        ldp     ra,LIMF
        call    MOV5
        call    MOV5
        lw      ra,CURL
        ghi     ra
        str     rb
        inc     rb
        glo     ra
        str     rb
        inc     rb
        ghi     r7
        str     rb
        inc     rb
        glo     r7
        str     rb
        inc     rb
        ldi     2
        str     rb
        inc     rb
        sw      rb,CSP
        lbr     XNEXT

DONEXT: ldp     ra,VADR2
        ldi     0
        str     ra
        inc     ra
        str     ra
        call    SKIP
        smi     'A'
        lbnf    NX1
        smi     26
        lbdf    NX1
        call    GETNAME
        call    NEEDNUM
        sw      rf,VADR2
NX1:    lw      rf,CSP
NX2:    ghi     rf
        xri     CSTK>>8
        lbnz    NX3
        glo     rf
        lbz     NXERR
NX3:    dec     rf
        ldn     rf
        xri     2
        lbnz    NXERR
        glo     rf
        smi     16
        plo     rf
        ghi     rf
        smbi    0
        phi     rf              ; rf = start of the FOR entry
        lw      ra,VADR2
        ghi     ra
        lbnz    NX4
        glo     ra
        lbz     NX5
NX4:    ldn     rf
        str     rsp
        ghi     ra
        xor
        lbnz    NX2
        inc     rf
        ldn     rf
        str     rsp
        glo     ra
        xor
        lbz     NX4B
        dec     rf
        lbr     NX2
NX4B:   dec     rf
NX5:    sw      rf,EPTR
        lda     rf
        phi     ra
        lda     rf
        plo     ra
        sw      ra,VADR
        ghi     rf
        phi     ra
        glo     rf
        plo     ra
        ldp     rb,LIMF
        call    MOV5
        call    MOV5
        lw      rf,VADR
        call    F1LD
        ldp     rf,STEPF
        call    F2LD
        call    FADD
        lw      rf,VADR
        call    F1ST
        ldp     rf,LIMF
        call    F2LD
        call    FCMP
        plo     rd
        ldp     ra,STEPF+1
        ldn     ra
        ani     80h
        lbnz    NXNEG
        glo     rd
        smi     2
        lbz     NXEND
        lbr     NXLOOP
NXNEG:  glo     rd
        smi     1
        lbz     NXEND
NXLOOP: lw      rf,EPTR
        glo     rf
        adi     12
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        lda     rf
        phi     ra
        lda     rf
        plo     ra
        sw      ra,CURL
        lda     rf
        phi     r7
        ldn     rf
        plo     r7
        lbr     XNEXT
NXEND:  lw      rf,EPTR
        sw      rf,CSP
        call    SKIP
        xri     ','
        lbnz    XNEXT
        inc     r7
        lbr     DONEXT

DOINPUT: ldp    ra,INFLG
        ldi     0
        str     ra
        call    SKIP
        xri     '#'
        lbnz    DI1
        call    CHNUM           ; INPUT#n,var[,var]: one line of the file each
        plo     rc
        ldp     ra,DCH
        glo     rc
        str     ra
        ldi     ','
        call    EXPCH
        ldp     ra,INFLG
        ldi     1
        str     ra
        lbr     DI2
DI1:    ldn     r7
        xri     '"'
        lbnz    DI2
        inc     r7
        call    PRSTR
        call    SKIP
        xri     ';'
        lbz     DI0
        ldn     r7
        xri     ','
        lbnz    SYNERR
DI0:    inc     r7
DI2:    call    GETVAR
        sw      rf,VADR
        call    KEEPTY
        ldp     r8,INFLG
        ldn     r8
        lbnz    DIF
        ldi     '?'
        call    OUTC
        ldi     ' '
        call    OUTC
        call    GETLINE
DIGOT:  ldp     r8,LTYPE
        ldn     r8
        lbz     DIN
        ldp     ra,LNLEN
        ldn     ra
        plo     rc              ; length
        ldp     rf,IBUF
        ldn     rf
        xri     '"'
        lbnz    DIS2
        inc     rf              ; "quoted": drop the quotes
        dec     rc
        glo     rc
        lbz     DIS2
        adi     (IBUF&0FFh)
        plo     ra
        ldi     IBUF>>8
        phi     ra
        ldn     ra
        xri     '"'
        lbnz    DIS2
        dec     rc
DIS2:   glo     rc
        call    MKSTR
        call    SASSIGN
        lbr     DIMORE
DIN:    sw      r7,SAVR7
        ldp     r7,IBUF
        call    EEXPR
        call    SKIP
        lbnz    SYNERR
        lw      r7,SAVR7
        lw      rf,VADR
        call    F1ST
DIMORE: call    SKIP
        xri     ','
        lbnz    XNEXT
        inc     r7
        lbr     DI2

DIF:    ldp     r8,DCH
        ldn     r8
        plo     ra
        ldi     1
        phi     ra
        call    RDGET
        lbnz    FILERR
        lbr     DIGOT

PRSTR:  ldn     r7
        lbz     PRSX
        inc     r7
        plo     rc
        xri     '"'
        lbz     PRSX
        glo     rc
        call    OUTC
        lbr     PRSTR
PRSX:   rtn

DOPRINT: ldp    ra,PFLAG
        ldi     0
        str     ra
        call    SKIP
        xri     '#'
        lbnz    PRL
        call    CHNUM           ; PRINT#n[,list]: the same output, to a file
        plo     rc
        ldp     ra,OUTCH
        glo     rc
        str     ra
        ldp     ra,COL
        ldn     ra
        plo     rc
        ldi     0
        str     ra
        ldp     ra,SCOL
        glo     rc
        str     ra
        ldp     ra,FERRV
        ldi     0
        str     ra
        ldp     ra,OUTMODE
        ldi     1
        str     ra
        call    SKIP
        lbz     PRL
        xri     ':'
        lbz     PRL
        ldi     ','
        call    EXPCH
PRL:    call    SKIP
        lbz     PRE
        xri     ':'
        lbz     PRE
        ldn     r7
        xri     T_ELSE
        lbz     PRE
        ldn     r7
        xri     ';'
        lbz     PRSEM
        ldn     r7
        xri     ','
        lbz     PRCOM
        ldn     r7
        xri     T_TAB
        lbz     PRTAB
        call    EVAL
        ldp     r8,VTYPE
        ldn     r8
        lbnz    PRS
        call    FOUT
        ldi     ' '
        call    OUTC
        lbr     PRD
PRS:    call    PRTOP
PRD:    ldp     ra,PFLAG
        ldi     0
        str     ra
        lbr     PRL
PRSEM:  inc     r7
        ldp     ra,PFLAG
        ldi     1
        str     ra
        lbr     PRL
PRCOM:  inc     r7
        ldp     ra,PFLAG
        ldi     1
        str     ra
TBZ:    ldi     ' '
        call    OUTC
        ldp     ra,COL
        ldn     ra
TBM:    smi     14
        lbdf    TBM
        adi     14
        lbnz    TBZ
        lbr     PRL
; TAB(n): spaces up to column n (first column is 0); nothing if already there or past it
PRTAB:  inc     r7
        ldi     '('
        call    EXPCH
        call    EEXPR
        ldi     ')'
        call    EXPCH
        call    FTOI
        lbnz    ILLQ
        ghi     rf
        lbnz    ILLQ            ; 0..255 (negative numbers have a high byte)
PRT1:   ldp     ra,COL
        glo     rf
        str     rsp
        ldn     ra
        sm                      ; COL - n
        lbdf    PRT2
        ldi     ' '
        call    OUTC
        lbr     PRT1
PRT2:   ldp     ra,PFLAG        ; like ';': a TAB at the end holds the line
        ldi     1
        str     ra
        lbr     PRL
PRE:    ldp     ra,PFLAG
        ldn     ra
        lbnz    PRE1
        call    NEWLN
PRE1:   ldp     r8,OUTMODE
        ldn     r8
        xri     1
        lbnz    XNEXT
        str     r8              ; D = 0: console again
        ldp     ra,SCOL
        ldn     ra
        plo     rc
        ldp     ra,COL
        glo     rc
        str     ra
        ldp     ra,FERRV
        ldn     ra
        lbz     XNEXT
        lbr     FILERR

DOLIST: ldp     ra,LSTLO
        ldi     0
        str     ra
        inc     ra
        str     ra
        inc     ra
        ldi     0FFh
        str     ra
        inc     ra
        str     ra
        call    SKIP
        smi     '0'
        lbnf    DL1
        smi     10
        lbdf    DL1
        call    PARSEW
        sw      rf,LSTLO
        sw      rf,LSTHI
DL1:    call    SKIP
        xri     '-'
        lbnz    DL5
        inc     r7
        ldp     ra,LSTHI
        ldi     0FFh
        str     ra
        inc     ra
        str     ra
        call    SKIP
        smi     '0'
        lbnf    DL5
        smi     10
        lbdf    DL5
        call    PARSEW
        sw      rf,LSTHI
DL5:    call    LISTLP
        lbr     XNEXT
LISTLP: ldp     ra,PROG
DL6:    sw      ra,VADR2
        ldn     ra
        xri     0FFh
        lbz     LSTX
        lda     ra
        phi     rf
        ldn     ra
        plo     rf
        ldp     r8,LSTLO
        call    CMPM
        smi     1
        lbz     DL9
        ldp     r8,LSTHI
        call    CMPM
        smi     2
        lbz     LSTX
        call    PRTW
        ldi     ' '
        call    OUTC
        lw      ra,VADR2
        glo     ra
        adi     3
        plo     ra
        ghi     ra
        adci    0
        phi     ra
DL7:    lda     ra
        lbz     DL8
        plo     rc
        shl
        lbdf    DLT
        glo     rc
        call    OUTC
        lbr     DL7
DLT:    glo     rc
        smi     80h
        plo     rc
        sw      ra,TMPW
        call    PRKW
        lw      ra,TMPW
        lbr     DL7
DL8:    call    NEWLN
DL9:    lw      ra,VADR2
        inc     ra
        inc     ra
        ldn     ra
        plo     rc
        dec     ra
        dec     ra
        ldi     0
        phi     rc
        glo     ra
        str     rsp
        glo     rc
        add
        plo     ra
        ghi     ra
        adci    0
        phi     ra
        lbr     DL6
LSTX:   rtn

; ---- expressions: result in FP1 -------------------------------------------------------------------
PUSHF:  lw      rb,ESPV
        ghi     rb
        smi     (ESTK>>8)+1
        lbdf    OMERR
        ldp     ra,FP1
        call    MOV5
        sw      rb,ESPV
        rtn
POPF1:  lw      rb,ESPV
        glo     rb
        smi     5
        plo     rb
        ghi     rb
        smbi    0
        phi     rb
        sw      rb,ESPV
        ghi     rb
        phi     ra
        glo     rb
        plo     ra
        ldp     rb,FP1
        lbr     MOV5

EEXPR:  call    EVAL            ; numeric expression
        lbr     NEEDNUM
EVAL:   call    EAND            ; any type
EOR1:   call    SKIP
        xri     T_OR
        lbnz    EORX
        inc     r7
        call    NEEDNUM
        call    PUSHF
        call    EAND
        call    NEEDNUM
        call    FTOI
        lbnz    ILLQ
        sw      rf,TMPW
        call    POPF1
        call    FTOI
        lbnz    ILLQ
        lw      rd,TMPW
        glo     rd
        str     rsp
        glo     rf
        or
        plo     rf
        ghi     rd
        str     rsp
        ghi     rf
        or
        phi     rf
        call    ITOF
        lbr     EOR1
EORX:   rtn

EAND:   call    ENOT
EAN1:   call    SKIP
        xri     T_AND
        lbnz    EANX
        inc     r7
        call    NEEDNUM
        call    PUSHF
        call    ENOT
        call    NEEDNUM
        call    FTOI
        lbnz    ILLQ
        sw      rf,TMPW
        call    POPF1
        call    FTOI
        lbnz    ILLQ
        lw      rd,TMPW
        glo     rd
        str     rsp
        glo     rf
        and
        plo     rf
        ghi     rd
        str     rsp
        ghi     rf
        and
        phi     rf
        call    ITOF
        lbr     EAN1
EANX:   rtn

ENOT:   call    SKIP
        xri     T_NOT
        lbnz    EREL
        inc     r7
        call    ENOT
        call    NEEDNUM
        call    FTOI
        lbnz    ILLQ
        glo     rf
        xri     0FFh
        plo     rf
        ghi     rf
        xri     0FFh
        phi     rf
        lbr     ITOF

EREL:   call    EADD
        ldp     ra,RELM
        ldi     0
        str     ra
ER1:    call    SKIP
        xri     '<'
        lbnz    ER2
        ldi     1
        lbr     ERB
ER2:    ldn     r7
        xri     '='
        lbnz    ER3
        ldi     2
        lbr     ERB
ER3:    ldn     r7
        xri     '>'
        lbnz    ERX
        ldi     4
ERB:    plo     rc
        ldp     ra,RELM
        glo     rc
        str     rsp
        ldn     ra
        or
        str     ra
        inc     r7
        lbr     ER1
ERX:    ldp     ra,RELM
        ldn     ra
        lbz     ERRET
        stxd                    ; keep the operator mask on the stack: the right side may nest
        ldp     r8,VTYPE
        ldn     r8
        lbz     ERNUM
        call    EADD
        call    NEEDSTR
        call    SCMP
        plo     rd
        call    SETNUM
        glo     rd
        lbr     ERCMP
ERNUM:  call    PUSHF
        call    EADD
        call    NEEDNUM
        call    F1TO2
        call    POPF1
        call    FCMP
ERCMP:  lbnz    ER4
        ldi     2
        lbr     ER6
ER4:    smi     1
        lbnz    ER5
        ldi     1
        lbr     ER6
ER5:    ldi     4
ER6:    plo     rc
        irx
        ldx
        str     rsp
        glo     rc
        and
        lbz     ERF
        ldp     rf,CNEG1
        lbr     F1LD
ERF:    lbr     FZERO1
ERRET:  rtn

EADD:   call    EMUL
EA1:    call    SKIP
        xri     '+'
        lbz     EA2
        ldn     r7
        xri     '-'
        lbnz    EAX
EA2:    ldp     r8,VTYPE
        ldn     r8
        lbz     EA2N
        ldn     r7
        xri     '+'
        lbnz    TMERR
        inc     r7
        call    EMUL
        call    NEEDSTR
        call    SCAT
        lbr     EA1
EA2N:   ldn     r7
        stxd
        inc     r7
        call    PUSHF
        call    EMUL
        call    NEEDNUM
        call    F1TO2
        call    POPF1
        irx
        ldx
        xri     '+'
        lbz     EA3
        call    FSUB
        lbr     EA1
EA3:    call    FADD
        lbr     EA1
EAX:    rtn

EMUL:   call    EUN
EM1:    call    SKIP
        xri     '*'
        lbz     EM2
        ldn     r7
        xri     '/'
        lbnz    EMX
EM2:    ldn     r7
        stxd
        inc     r7
        call    NEEDNUM
        call    PUSHF
        call    EUN
        call    NEEDNUM
        call    F1TO2
        call    POPF1
        irx
        ldx
        xri     '*'
        lbz     EM3
        ldp     ra,FP2
        ldn     ra
        lbz     DIVZ
        call    FDIV
        lbr     EM1
EM3:    call    FMUL
        lbr     EM1
EMX:    rtn

EUN:    call    SKIP
        xri     '-'
        lbnz    EU1
        inc     r7
        call    EUN
        call    NEEDNUM
        lbr     FNEG
EU1:    ldn     r7
        xri     '+'
        lbnz    EPOW
        inc     r7
        call    EUN
        lbr     NEEDNUM

EPOW:   call    EPRIM
EP1:    call    SKIP
        xri     '^'
        lbnz    EPX
        inc     r7
        call    NEEDNUM
        call    PUSHF
        call    EUN
        call    NEEDNUM
        fop     F1ST,POWY        ; y
        call    POPF1
        fop     F1ST,POWX        ; x
        fop     F1LD,POWY
        call    FINT
        fop     F2LD,POWY
        call    FCMP
        lbnz    EPGEN           ; not a whole number
        fop     F1LD,POWY
        call    FTOI
        lbnz    EPGEN
        ldp     ra,NEGF
        ghi     rf
        ani     80h
        str     ra
        lbz     EPA
        glo     rf
        sdi     0
        plo     rf
        ghi     rf
        sdbi    0
        phi     rf
EPA:    ghi     rf
        lbnz    EPGEN           ; over 255: too many multiplications
        ldp     ra,POWN
        glo     rf
        str     ra
        fop     F1LD,POWX
        fop     F1ST,TMPF
        fop     F1LD,CONE
EPL:    ldp     ra,POWN
        ldn     ra
        lbz     EPD
        smi     1
        str     ra
        fop     F2LD,TMPF
        call    FMUL
        lbnz    EPGEN           ; overflow: POWGEN decides (x^-n may still fit)
        lbr     EPL
EPD:    ldp     ra,NEGF
        ldn     ra
        lbz     EP1
        call    F1TO2
        ldp     ra,FP2
        ldn     ra
        lbz     EPGEN
        fop     F1LD,CONE
        call    FDIV
        lbz     EP1
EPGEN:  call    POWGEN
        lbr     EP1
EPX:    rtn

EPRIM:  call    SKIP
        lbz     SYNERR
        plo     rc
        xri     '('
        lbz     EPAR
        glo     rc
        xri     '"'
        lbz     STRLIT
        glo     rc
        xri     '.'
        lbz     EPNUM
        glo     rc
        smi     '0'
        lbnf    EPT
        smi     10
        lbnf    EPNUM
EPT:    glo     rc
        smi     80h
        lbdf    EPFN
        call    GETVAR
        ldp     r8,VTYPE
        ldn     r8
        lbnz    STRVAR
        lbr     F1LD
EPNUM:  call    SETNUM
        lbr     ATOF
EPAR:   inc     r7
        call    EVAL
        ldi     ')'
        lbr     EXPCH
EPFN:   ldn     r7
        xri     T_USR
        lbz     FNUSR
        ldn     r7
        smi     T_SIN
        lbdf    EPF2
        ldn     r7
        smi     T_RND
        lbnf    EPF1
        smi     T_TAB-T_RND     ; RND and SQR are numeric
        lbnf    EPF2
        lbr     SYNERR
EPF1:   ldn     r7
        smi     T_LEFT
        lbdf    SFN
EPF2:   ldn     r7
        stxd                    ; function token (nested calls must not disturb it)
        inc     r7
        ldi     '('
        call    EXPCH
        call    EEXPR
        ldi     ')'
        call    EXPCH
        irx
        ldx
        plo     rc
        xri     T_ABS
        lbz     FNABS
        glo     rc
        xri     T_INT
        lbz     FINT
        glo     rc
        xri     T_SGN
        lbz     FNSGN
        glo     rc
        xri     T_PEEK
        lbz     FNPEEK
        glo     rc
        xri     T_RND
        lbz     FNRND
        glo     rc
        xri     T_SQR
        lbz     FNSQR
        glo     rc
        xri     T_SIN
        lbz     FNSIN
        glo     rc
        xri     T_COS
        lbz     FNCOS
        glo     rc
        xri     T_ATN
        lbz     FNATN
        glo     rc
        xri     T_LOG
        lbz     FNLOG
        glo     rc
        xri     T_EXP
        lbz     FNEXP
        glo     rc
        xri     T_EOF
        lbz     FNEOF
        lbr     SYNERR
FNABS:  ldp     ra,FP1+1
        ldn     ra
        ani     7Fh
        str     ra
        rtn
FNSGN:  ldp     ra,FP1
        ldn     ra
        lbz     FNSX
        ldp     ra,SGNF
        ldp     rb,FP1+1
        ldn     rb
        ani     80h
        str     ra
        ldp     rf,CONE
        call    F1LD
        ldp     ra,SGNF
        ldn     ra
        str     rsp
        ldp     ra,FP1+1
        ldn     ra
        or
        str     ra
FNSX:   rtn
FNPEEK: call    FTOI
        lbnz    ILLQ
        ldn     rf
        plo     rf
        ldi     0
        phi     rf
        lbr     ITOF

        include "flow.inc"
        include "math.inc"
        include "trans.inc"
        include "strings.inc"
        include "arrays.inc"
        include "data.inc"
        include "files.inc"
        include "mcode.inc"

; ---- file statements (ROM file layer, see ../rom/fs.inc) ------------------------------------------------
CLOSEALL: ldi   0
        plo     ra
        call    FSCLOSE
        ldi     1
        plo     ra
        call    FSCLOSE
        rtn
; FILERR: D = file layer error code
FILERR: plo     rc
        ldp     ra,TOKV
        glo     rc
        str     ra
        call    CLOSEALL
        ldp     ra,OUTMODE
        ldi     0
        str     ra
        ldp     ra,TOKV
        ldn     ra
        xri     3
        lbz     FE3
        ldn     ra
        xri     6
        lbz     FE6
        ldn     ra
        xri     7
        lbz     FE6
        call    CONPUTS
        db      CR,LF,"?FILE ERROR ",0
        ldp     ra,TOKV
        ldn     ra
        call    CONHEX2
        lbr     ERRTAIL
FE3:    call    CONPUTS
        db      CR,LF,"?FILE NOT FOUND",0
        lbr     ERRTAIL
FE6:    call    CONPUTS
        db      CR,LF,"?DISK FULL",0
        lbr     ERRTAIL

; GETFN: R7 at "name".  D = 1: add .BAS when the name has no extension.  Returns RF = 11 byte name (FS_NB)
GETFN:  plo     rc
        ldp     ra,TOKV
        glo     rc
        str     ra
        ldi     '"'
        call    EXPCH
        ldp     rb,FNB
        ldi     0
        plo     rc
GF1:    ldn     r7
        lbz     GF9
        inc     r7
        plo     rd
        xri     '"'
        lbz     GF9
        glo     rc
        smi     13
        lbdf    SYNERR
        glo     rd
        str     rb
        inc     rb
        inc     rc
        lbr     GF1
GF9:    ldi     0
        str     rb
        ldp     ra,TOKV
        ldn     ra
        lbz     GF5
        ldp     rb,FNB
GF2:    ldn     rb
        lbz     GF3
        xri     '.'
        lbz     GF5
        inc     rb
        lbr     GF2
GF3:    ldi     '.'
        str     rb
        inc     rb
        ldi     'B'
        str     rb
        inc     rb
        ldi     'A'
        str     rb
        inc     rb
        ldi     'S'
        str     rb
        inc     rb
        ldi     0
        str     rb
GF5:    ldp     rf,FNB
        call    FSNAME
        lbnz    FILERR
        rtn

; RDGET: FSGETLN into IBUF (RA set by the caller); LNLEN = length, D = its result
RDGET:  ldp     rf,IBUF
        call    FSGETLN
        plo     rd
        ldp     r8,LNLEN
        glo     rc
        str     r8
        glo     rd
        rtn
; RDLINE: next non-empty line of channel 0 into IBUF.  D = 0 line ready, 1 end of file
RDLINE: ldi     0
        plo     ra
        phi     ra
        call    RDGET
        lbz     RLOK
        xri     E_EOF
        lbnz    RLERR
        ldi     1
RLOK:   rtn
RLERR:  xri     E_EOF
        lbr     FILERR

DOLOAD: call    LOADF
        lbr     XDONE
; LOADF: R7 at "name".  Replaces the program; returns when the file is read.
LOADF:  call    CLSDATA
        ldi     1
        call    GETFN
        ldi     0
        phi     ra
        plo     ra
        call    FSOPEN
        lbnz    FILERR
        ldp     r8,CURL         ; the old program is going: errors from here name no line
        ldi     0
        str     r8
        inc     r8
        str     r8
        call    NEWP
LD1:    call    RDLINE
        lbnz    LD9
        ldp     r7,IBUF
        call    SKIP
        smi     '0'
        lbnf    LD1
        smi     10
        lbdf    LD1
        call    ENTER
        lbr     LD1
LD9:    lbr     CLOSEALL        ; (returns to LOADF's caller)

DOSAVE: call    CLSDATA
        ldp     ra,OUTCH
        ldi     1
        str     ra
        ldi     1
        call    GETFN
        ldi     1
        phi     ra
        plo     ra
        call    FSOPEN
        lbnz    FILERR
        ldp     ra,FERRV
        ldi     0
        str     ra
        ldp     ra,OUTMODE
        ldi     1
        str     ra
        ldp     ra,LSTLO
        ldi     0
        str     ra
        inc     ra
        str     ra
        inc     ra
        ldi     0FFh
        str     ra
        inc     ra
        str     ra
        call    LISTLP
        ldp     ra,OUTMODE
        ldi     0
        str     ra
        ldi     1
        plo     ra
        call    FSCLOSE
        lbnz    FILERR
        ldp     ra,FERRV
        ldn     ra
        lbz     XNEXT
        lbr     FILERR

DOKILL: ldi     0
        call    GETFN
        call    FSDELETE
        lbnz    FILERR
        lbr     XNEXT

DOFILES: call   FSDIRFIRST
        lbnz    FILERR
DF1:    ldp     rf,DBUF
        call    FSDIRNEXT
        lbz     DF2
        xri     E_EOF
        lbz     XNEXT
        xri     E_EOF
        lbr     FILERR
DF2:    ldp     rb,DBUF
        ldi     8
        plo     rc
DF3:    lda     rb
        call    OUTC
        dec     rc
        glo     rc
        lbnz    DF3
        ldi     '.'
        call    OUTC
        ldi     3
        plo     rc
DF4:    lda     rb
        call    OUTC
        dec     rc
        glo     rc
        lbnz    DF4
        ldi     ' '
        call    OUTC
        ldi     ' '
        call    OUTC
        lda     rb              ; attribute
        ani     10h
        lbz     DF5
        call    CONPUTS
        db      "<DIR>",0
        lbr     DF7
DF5:    ldp     rb,N32
        ldp     ra,DBUF+12
        ldi     4
        plo     rc
DF6:    lda     ra
        str     rb
        inc     rb
        dec     rc
        glo     rc
        lbnz    DF6
        call    PRTN
DF7:    call    NEWLN
        lbr     DF1

; BLOAD "name",addr  /  BSAVE "name",addr,length
DOBLOAD: ldi    0
        call    GETFN
        ldi     ','
        call    EXPCH
        call    EEXPR
        call    FTOU
        lbnz    ILLQ
        lbdf    ILLQ
        sw      rf,PKADR
        ldp     rf,FS_NB
        ldi     0
        phi     ra
        plo     ra
        call    FSOPEN
        lbnz    FILERR
        lw      rf,PKADR
        ldi     0FFh
        phi     rc
        plo     rc
        ldi     0
        plo     ra
        call    FSREAD
        lbnz    FILERR
        ldi     0
        plo     ra
        call    FSCLOSE
        lbnz    FILERR
        lbr     XNEXT
DOBSAVE: ldi    0
        call    GETFN
        ldi     ','
        call    EXPCH
        call    EEXPR
        call    FTOU
        lbnz    ILLQ
        lbdf    ILLQ
        sw      rf,PKADR
        ldi     ','
        call    EXPCH
        call    EEXPR
        call    FTOU
        lbnz    ILLQ
        lbdf    ILLQ
        sw      rf,VADR2
        ldp     rf,FS_NB
        ldi     1
        phi     ra
        plo     ra
        call    FSOPEN
        lbnz    FILERR
        lw      rf,PKADR
        lw      rc,VADR2
        ldi     1
        plo     ra
        call    FSWRITE
        lbnz    FILERR
        ldi     1
        plo     ra
        call    FSCLOSE
        lbnz    FILERR
        lbr     XNEXT

; ---- the rest of the image: console, SD, floating point, files, number library ----------

; constants BASIC loads itself; the ROM's copies (numlib.inc) have no fixed address
CHALF:  db      80h,00h,00h,00h,00h
CNEG1:  db      81h,80h,00h,00h,00h
CONE:   db      81h,00h,00h,00h,00h
IMGEND:
HEAP    equ     (IMGEND+0FFh)&0FF00h    ; string heap: first page after the image
        if      HEAP+1000h>STRTOP
        error   "less than 4K left for strings"
        endif

        end
