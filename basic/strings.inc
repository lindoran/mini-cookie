; strings.inc - string variables, heap and functions.  Included by basic.asm.
;
;  A string value is a descriptor on the temporary stack that owns a heap block
;  [owner hi][owner lo][len][data].  A block is live when its owner is below TSP
;  (variables sit under the temporary stack) or inside the arrays, and still points at it, so the
;  collector is a single pass.  Any allocation can move strings: re-read
;  descriptors after NEWTMP, never hold a data pointer across it.

TMERR:  call    CONPUTS
        db      CR,LF,"?TYPE MISMATCH",0
        lbr     ERRTAIL
LONGERR: call   CONPUTS
        db      CR,LF,"?STRING TOO LONG",0
        lbr     ERRTAIL
OSERR:  call    CONPUTS
        db      CR,LF,"?OUT OF STRING SPACE",0
        lbr     ERRTAIL
CPLXERR: call   CONPUTS
        db      CR,LF,"?FORMULA TOO COMPLEX",0
        lbr     ERRTAIL

NEEDNUM: ldp    r8,VTYPE
        ldn     r8
        lbnz    TMERR
        rtn
NEEDSTR: ldp    r8,VTYPE
        ldn     r8
        lbz     TMERR
        rtn
SETNUM: ldp     r8,VTYPE
        ldi     0
        str     r8
        rtn
SETSTR: ldp     r8,VTYPE
        ldi     1
        str     r8
        rtn
KEEPTY: ldp     r8,VTYPE        ; LTYPE = VTYPE
        ldn     r8
        plo     rc
        ldp     r8,LTYPE
        glo     rc
        str     r8
        rtn

; TOP: RA = top temporary descriptor.  POPS: drop it.
TOP:    lw      ra,TSP
        glo     ra
        smi     3
        plo     ra
        rtn
POPS:   ldp     r8,TSP+1
        ldn     r8
        smi     3
        str     r8
        rtn
; LOADS: RD -> descriptor; RC = length, RA = data, RD advanced
LOADS:  lda     rd
        plo     rc
        ldi     0
        phi     rc
        lda     rd
        phi     ra
        lda     rd
        plo     ra
        rtn

; NEWTMP: D = length.  Push a new temporary: RA = descriptor, RB = data.  Keeps R7.
NEWTMP: plo     rc
        lw      ra,TSP
        glo     ra
        xri     TSTKEND&0FFh
        lbz     CPLXERR
        call    FITS
        lbnf    NT1
        call    GC
        call    FITS
        lbdf    OSERR
NT1:    lw      rf,FRE
        lw      ra,TSP
        ghi     ra              ; header
        str     rf
        inc     rf
        glo     ra
        str     rf
        inc     rf
        glo     rc
        str     rf
        inc     rf
        glo     rc              ; descriptor
        str     ra
        inc     ra
        ghi     rf
        str     ra
        inc     ra
        glo     rf
        str     ra
        inc     ra
        sw      ra,TSP
        ghi     rf
        phi     rb
        glo     rf
        plo     rb
        glo     rc
        str     rsp
        glo     rf
        add
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        sw      rf,FRE
        glo     ra
        smi     3
        plo     ra
        rtn
; FITS: DF = 1 when a block of RC.0 bytes would run past the string heap
FITS:   lw      rf,FRE
        glo     rc
        str     rsp
        glo     rf
        add
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        glo     rf
        adi     3
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        ldp     ra,STRTOP       ; DF = STRTOP < end of block
        glo     rf
        str     rsp
        glo     ra
        sm
        ghi     rf
        str     rsp
        ghi     ra
        smb
        ldi     0
        shlc
        xri     1
        shr
        rtn

; GC: slide the live blocks down.  Keeps RC.0 and R7.
GC:     glo     rc
        stxd
        ldp     rd,HEAP         ; source
        ldp     rf,HEAP         ; destination
GC1:    lw      ra,FRE
        glo     ra
        str     rsp
        glo     rd
        sm
        ghi     ra
        str     rsp
        ghi     rd
        smb
        lbdf    GCX
        lda     rd              ; owner
        phi     ra
        lda     rd
        plo     ra
        lda     rd              ; length
        plo     rc
        ghi     ra              ; below the descriptors: the program window
        smi     SVARS>>8
        lbnf    GCARY
        lw      rb,TSP          ; a variable or a live temporary: owner < TSP ?
        glo     rb
        str     rsp
        glo     ra
        sm
        ghi     rb
        str     rsp
        ghi     ra
        smb
        lbnf    GCOWN
        lbr     GCDEAD
GCARY:  lw      rb,ARYBOT       ; an element of a string array ?
        glo     rb
        str     rsp
        glo     ra
        sm
        ghi     rb
        str     rsp
        ghi     ra
        smb
        lbnf    GCDEAD
GCOWN:  inc     ra              ; does the owner still point here?
        ghi     rd
        str     rsp
        lda     ra
        xor
        lbnz    GCDEAD
        glo     rd
        str     rsp
        ldn     ra
        xor
        lbnz    GCDEAD
        glo     rf              ; RB = new data address
        adi     3
        plo     rb
        ghi     rf
        adci    0
        phi     rb
        glo     rb
        str     ra
        dec     ra
        ghi     rb
        str     ra
        dec     ra
        ghi     ra
        str     rf
        inc     rf
        glo     ra
        str     rf
        inc     rf
        glo     rc
        str     rf
        inc     rf
GCC:    glo     rc
        lbz     GC1
        lda     rd
        str     rf
        inc     rf
        dec     rc
        lbr     GCC
GCDEAD: glo     rc
        str     rsp
        glo     rd
        add
        plo     rd
        ghi     rd
        adci    0
        phi     rd
        lbr     GC1
GCX:    sw      rf,FRE
        irx
        ldx
        plo     rc
        rtn

; ADOPT: the block of temporary RA now belongs to descriptor RB
ADOPT:  lda     ra
        str     rb
        inc     rb
        lda     ra
        str     rb
        phi     rf
        inc     rb
        ldn     ra
        str     rb
        plo     rf
        dec     rb
        dec     rb
        glo     rf
        smi     3
        plo     rf
        ghi     rf
        smbi    0
        phi     rf
        ghi     rb
        str     rf
        inc     rf
        glo     rb
        str     rf
        rtn
SASSIGN: call   TOP             ; variable at VADR = top temporary
        lw      rb,VADR
        call    ADOPT
        lbr     POPS

; MKSTR: D = length, RF = source outside the heap.  Pushes a temporary.
MKSTR:  plo     rc
        ghi     rf
        stxd
        glo     rf
        stxd
        glo     rc
        call    NEWTMP
        ldn     ra
        plo     rc
        ldi     0
        phi     rc
        irx
        ldxa
        plo     ra
        ldx
        phi     ra
        call    MEMDN
        lbr     SETSTR

; primaries
STRLIT: inc     r7
        ghi     r7
        phi     rf
        glo     r7
        plo     rf
        ldi     0
        plo     rd
SL1:    ldn     rf
        lbz     SL2
        xri     '"'
        lbz     SL2
        inc     rf
        inc     rd
        lbr     SL1
SL2:    glo     rd
        call    NEWTMP
        ldn     ra
        plo     rc
SL3:    glo     rc
        lbz     SL4
        lda     r7
        str     rb
        inc     rb
        dec     rc
        lbr     SL3
SL4:    ldn     r7
        xri     '"'
        lbnz    SETSTR
        inc     r7
        lbr     SETSTR

STRVAR: ghi     rf              ; RF = variable descriptor
        stxd
        glo     rf
        stxd
        ldn     rf
        call    NEWTMP          ; may move the variable's data
        irx
        ldxa
        plo     rd
        ldx
        phi     rd
        call    LOADS
        call    MEMDN
        lbr     SETSTR

; SCAT: [a][b] -> [a+b]
SCAT:   lw      ra,TSP
        glo     ra
        smi     6
        plo     ra
        ldn     ra
        str     rsp
        inc     ra
        inc     ra
        inc     ra
        ldn     ra
        add
        lbdf    LONGERR
        call    NEWTMP
        lw      rd,TSP
        glo     rd
        smi     9
        plo     rd
        call    LOADS
        call    MEMDN
        call    LOADS
        call    MEMDN
        call    TOP
        ghi     ra
        phi     rb
        glo     ra
        smi     6
        plo     rb
        call    ADOPT
        call    POPS
        lbr     POPS

; SCMP: compare [a][b], drop both.  D = 0 equal, 1 a < b, 2 a > b
SCMP:   lw      rd,TSP
        glo     rd
        smi     6
        plo     rd
        call    LOADS
        ghi     ra
        phi     rb              ; RB = a
        glo     ra
        plo     rb
        glo     rc
        plo     rf              ; RF.0 = len a
        call    LOADS           ; RA = b, RC.0 = len b
        call    POPS
        call    POPS
SC1:    glo     rf
        lbz     SCA
        glo     rc
        lbz     SCGT
        lda     ra
        str     rsp
        lda     rb
        sm
        lbz     SCN
        lbdf    SCGT
SCLT:   ldi     1
        rtn
SCGT:   ldi     2
        rtn
SCN:    dec     rf
        dec     rc
        lbr     SC1
SCA:    glo     rc
        lbnz    SCLT
        ldi     0
        rtn

PRTOP:  call    TOP
        ghi     ra
        phi     rd
        glo     ra
        plo     rd
        call    LOADS
STPT1:    glo     rc
        lbz     POPS
        lda     ra
        call    OUTC
        dec     rc
        lbr     STPT1

; SUBSTR: replace the top temporary by SCNT characters from SSTART (both clipped)
SUBSTR: call    TOP
        ldp     r8,SSTART
        ldn     r8
        str     rsp
        ldn     ra
        sm                      ; len - start
        lbdf    SU1
        ldn     ra
        str     r8              ; start = len
        ldi     0
SU1:    str     rsp             ; characters available
        ldp     r8,SCNT
        ldn     r8
        sm
        lbnf    SU2
        ldx
        str     r8
SU2:    ldn     r8
        call    NEWTMP
        lw      rd,TSP
        glo     rd
        smi     6
        plo     rd
        call    LOADS
        ldp     r8,SSTART
        ldn     r8
        str     rsp
        glo     ra
        add
        plo     ra
        ghi     ra
        adci    0
        phi     ra
        ldp     r8,SCNT
        ldn     r8
        plo     rc
        call    MEMDN
        call    TOP
        ghi     ra
        phi     rb
        glo     ra
        smi     3
        plo     rb
        call    ADOPT
        call    POPS
        lbr     SETSTR

; ---- functions --------------------------------------------------------------
SFN:    lda     r7
        stxd
        ldi     '('
        call    EXPCH
        irx
        ldx
        plo     rc
        xri     T_LEN
        lbz     FNLEN
        glo     rc
        xri     T_ASC
        lbz     FNASC
        glo     rc
        xri     T_VAL
        lbz     FNVAL
        glo     rc
        xri     T_CHR
        lbz     FNCHR
        glo     rc
        xri     T_STR
        lbz     FNSTR
        glo     rc
        xri     T_LEFT
        lbz     FNLEFT
        glo     rc
        xri     T_RIGHT
        lbz     FNRIGHT
        glo     rc
        xri     T_MID
        lbz     FNMID
        lbr     SYNERR

SARG:   call    EVAL            ; "string)"
        call    NEEDSTR
        ldi     ')'
        lbr     EXPCH
SARGC:  call    EVAL            ; "string,"
        call    NEEDSTR
        ldi     ','
        lbr     EXPCH
BYTEARG: call   EEXPR           ; D = 0..255
        call    FTOU
        lbnz    ILLQ
        lbdf    ILLQ
        ghi     rf
        lbnz    ILLQ
        glo     rf
        rtn

FNLEN:  call    SARG
        call    TOP
        ldn     ra
        plo     rf
FNBYTE: ldi     0
        phi     rf
        call    POPS
        call    SETNUM
        lbr     ITOF
FNASC:  call    SARG
        call    TOP
        ldn     ra
        lbz     ILLQ
        inc     ra
        lda     ra
        phi     rd
        ldn     ra
        plo     rd
        ldn     rd
        plo     rf
        lbr     FNBYTE

FNCHR:  call    BYTEARG
        stxd
        ldi     ')'
        call    EXPCH
        ldp     rf,SBUF
        irx
        ldx
        str     rf
        ldi     1
        lbr     MKSTR

FNSTR:  call    EEXPR
        ldi     ')'
        call    EXPCH
        ldp     r8,SLEN
        ldi     0
        str     r8
        ldp     r8,OUTMODE
        ldn     r8
        plo     rc
        ldi     2
        str     r8
        ldp     r8,OSAVE
        glo     rc
        str     r8
        call    FOUT
        ldp     r8,OSAVE
        ldn     r8
        plo     rc
        ldp     r8,OUTMODE
        glo     rc
        str     r8
        ldp     rf,SBUF
        ldp     r8,SLEN
        ldn     r8
        lbr     MKSTR

FNVAL:  call    SARG
        call    TOP
        ghi     ra
        phi     rd
        glo     ra
        plo     rd
        call    LOADS
        ldp     rb,VBUF
        call    MEMDN
        ldi     0
        str     rb
        call    POPS
        call    SETNUM
        ghi     r7
        stxd
        glo     r7
        stxd
        ldp     r7,VBUF
        call    NUMAT
        irx
        ldxa
        plo     r7
        ldx
        phi     r7
        rtn

FNLEFT: call    SARGC
        call    BYTEARG
        stxd
        ldi     ')'
        call    EXPCH
        ldp     r8,SSTART
        ldi     0
        str     r8
        ldp     r8,SCNT
        irx
        ldx
        str     r8
        lbr     SUBSTR

FNRIGHT: call   SARGC
        call    BYTEARG
        stxd
        ldi     ')'
        call    EXPCH
        ldp     r8,SCNT
        irx
        ldx
        str     r8
        call    TOP
        ldp     r8,SCNT
        ldn     r8
        str     rsp
        ldn     ra
        sm                      ; len - n
        lbdf    STFR1
        ldi     0
STFR1:    plo     rc
        ldp     r8,SSTART
        glo     rc
        str     r8
        lbr     SUBSTR

FNMID:  call    SARGC
        call    BYTEARG
        lbz     ILLQ
        smi     1
        stxd                    ; start
        call    SKIP
        xri     ','
        lbnz    STFM1
        inc     r7
        call    BYTEARG
        lbr     STFM2
STFM1:    ldi     255
STFM2:    stxd                    ; count
        ldi     ')'
        call    EXPCH
        ldp     r8,SCNT
        irx
        ldxa
        str     r8
        ldp     r8,SSTART
        ldx
        str     r8
        lbr     SUBSTR

; NUMAT: FP1 = the signed number at R7 (0 if there is none); R7 is left after it
NUMAT:  call    SKIP
        xri     '-'
        lbnz    VL1
        inc     r7
        ldi     1
        lbr     VL3
VL1:    ldn     r7
        xri     '+'
        lbnz    VL2
        inc     r7
VL2:    ldi     0
VL3:    stxd                    ; sign
        call    SKIP
        xri     '.'
        lbz     VL4
        ldn     r7
        smi     '0'
        lbnf    VL0
        smi     10
        lbdf    VL0
VL4:    call    ATOF
        lbr     VL5
VL0:    call    FZERO1
VL5:    irx
        ldx
        lbz     VL6
        call    FNEG
VL6:    rtn
