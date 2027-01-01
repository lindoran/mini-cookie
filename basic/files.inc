; files.inc - data files: OPEN "I"|"O",#n,"name"  CLOSE [#n,..]  PRINT#n  INPUT#n  EOF(n)
;  Channel #1 and #2 are file layer channels 0 and 1, shared with LOAD/BLOAD (#1) and
;  SAVE/BSAVE (#2).  PRINT# and INPUT# are in basic.asm with PRINT and INPUT.

; CHNUM: R7 at [#]n.  D = channel 0 or 1
CHNUM:  call    SKIP
        xri     '#'
        lbnz    CN1
        inc     r7
CN1:    call    EEXPR
; CHVAL: FP1 = 1 or 2 -> D = 0 or 1
CHVAL:  call    FTOU
        lbnz    ILLQ
        lbdf    ILLQ
        ghi     rf
        lbnz    ILLQ
        glo     rf
        smi     1
        lbz     CNX
        smi     1
        lbnz    ILLQ
        ldi     1
CNX:    rtn

DOOPEN: ldi     '"'
        call    EXPCH
        ldn     r7
        inc     r7
        ani     0DFh            ; either case
        plo     rc
        xri     'I'
        lbz     OP1
        glo     rc
        xri     'O'
        lbnz    SYNERR
        ldi     1
OP1:    plo     rc              ; 0 read, 1 write
        ldp     ra,OMODE
        glo     rc
        str     ra
        ldi     '"'
        call    EXPCH
        ldi     ','
        call    EXPCH
        call    CHNUM
        plo     rc
        ldp     ra,DCH
        glo     rc
        str     ra
        ldi     ','
        call    EXPCH
        ldi     0               ; no default extension
        call    GETFN
        ldp     r8,DCH
        ldn     r8
        plo     ra
        ldp     r8,OMODE
        ldn     r8
        phi     ra
        call    FSOPEN
        lbnz    FILERR
        lbr     XNEXT

DOCLOSE: call   SKIP
        lbz     CLA
        xri     ':'
        lbz     CLA
        ldn     r7
        xri     T_ELSE
        lbz     CLA
CL1:    call    CHNUM
        plo     ra
        call    FSCLOSE
        call    CLCHK
        call    SKIP
        xri     ','
        lbnz    XNEXT
        inc     r7
        lbr     CL1
CLA:    call    CLSDATA
        lbr     XNEXT

; CLSDATA: close both, reporting a failed write (CLOSEALL is for after an error)
CLSDATA: ldi    0
        plo     ra
        call    FSCLOSE
        call    CLCHK
        ldi     1
        plo     ra
        call    FSCLOSE
; CLCHK: D from FSCLOSE; "not open" is fine
CLCHK:  lbz     CLOK
        xri     9
        lbz     CLOK
        xri     9
        lbr     FILERR
CLOK:   rtn

FNEOF:  call    CHVAL
        plo     ra
        call    FSEOF
        lbz     FZERO1          ; more to read: 0
        xri     E_EOF
        lbz     FNE1
        xri     E_EOF
        lbr     FILERR
FNE1:   ldp     rf,CNEG1        ; at the end: -1
        lbr     F1LD
