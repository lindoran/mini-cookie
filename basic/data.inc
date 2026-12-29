; data.inc - DATA, READ, RESTORE.  Included by basic.asm.
;  DREC is the line being read, DPTR the position in it (0 = its start).  The
;  tokenizer leaves DATA items as typed, so they are parsed from plain text.

OODATA: call    CONPUTS
        db      CR,LF,"?OUT OF DATA",0
        lbr     ERRTAIL

DRESET: ldp     r8,DREC         ; DREC, DPTR and DMODE are contiguous
        ldi     PROG>>8
        str     r8
        inc     r8
        ldi     PROG&0FFh
        str     r8
        inc     r8
        ldi     0
        str     r8
        inc     r8
        str     r8
        inc     r8
        str     r8
        rtn

; executing a DATA statement: skip to a ':' outside quotes, or the end of line
DODATA: ldn     r7
        lbz     XSTMT
        xri     ':'
        lbz     XSTMT
        lda     r7
        xri     '"'
        lbnz    DODATA
DDQ:    ldn     r7
        lbz     XSTMT
        lda     r7
        xri     '"'
        lbnz    DDQ
        lbr     DODATA

DOREAD: call    GETVAR
        sw      rf,VADR
        call    KEEPTY
        ghi     r7
        stxd
        glo     r7
        stxd
        call    DNEXT           ; R7 = next item
        call    SKIP
        ldp     r8,LTYPE
        ldn     r8
        lbz     RDNUM
        ldn     r7
        xri     '"'
        lbnz    RDBARE
        inc     r7
        ghi     r7
        phi     rf
        glo     r7
        plo     rf
        ldi     0
        plo     rd
RDQ:    ldn     r7
        lbz     RDSTR
        lda     r7
        xri     '"'
        lbz     RDSTR
        inc     rd
        lbr     RDQ
RDBARE: ghi     r7
        phi     rf
        glo     r7
        plo     rf
        ldi     0
        plo     rd              ; length so far
        plo     rc              ; length without trailing spaces
RDB1:   ldn     r7
        lbz     RDB3
        xri     ','
        lbz     RDB3
        ldn     r7
        xri     ':'
        lbz     RDB3
        inc     rd
        lda     r7
        xri     ' '
        lbz     RDB1
        glo     rd
        plo     rc
        lbr     RDB1
RDB3:   glo     rc
        plo     rd
RDSTR:  call    DEND
        glo     rd
        call    MKSTR
        call    SASSIGN
        lbr     RDMORE
RDNUM:  call    NUMAT
        call    DEND
        lw      rf,VADR
        call    F1ST
RDMORE: irx
        ldxa
        plo     r7
        ldx
        phi     r7
        call    SKIP
        xri     ','
        lbnz    XNEXT
        inc     r7
        lbr     DOREAD

; DEND: an item must end here; remember the place
DEND:   call    SKIP
        lbz     DTDE1
        xri     ','
        lbz     DTDE1
        ldn     r7
        xri     ':'
        lbnz    DBAD
DTDE1:    sw      r7,DPTR
        ldp     r8,DMODE
        ldi     1
        str     r8
        rtn
DBAD:   lw      ra,DREC         ; blame the DATA line
        sw      ra,CURL
        lbr     SYNERR

; DNEXT: leave R7 at the next item
DNEXT:  lw      r7,DPTR
        ldp     r8,DMODE
        ldn     r8
        lbz     DS1
        call    SKIP
        xri     ','
        lbnz    DS1
        inc     r7
        rtn
DS1:    lw      ra,DREC
        ldn     ra
        xri     0FFh
        lbz     OODATA
        ghi     r7
        lbnz    DS2
        glo     ra              ; start of this line's text
        adi     3
        plo     r7
        ghi     ra
        adci    0
        phi     r7
DS2:    ldn     r7
        lbz     DSNEXT
        plo     rc
        xri     T_DATA
        lbz     DSFOUND
        glo     rc
        xri     T_REM
        lbz     DSNEXT
        inc     r7
        glo     rc
        xri     '"'
        lbnz    DS2
DSQ:    ldn     r7
        lbz     DSNEXT
        lda     r7
        xri     '"'
        lbnz    DSQ
        lbr     DS2
DSNEXT: lw      ra,DREC
        inc     ra
        inc     ra
        ldn     ra
        dec     ra
        dec     ra
        str     rsp
        glo     ra
        add
        plo     ra
        ghi     ra
        adci    0
        phi     ra
        sw      ra,DREC
        ldi     0
        phi     r7
        plo     r7
        lbr     DS1
DSFOUND: inc    r7
        rtn

DOREST: call    SKIP
        smi     '0'
        lbnf    RS1
        smi     10
        lbdf    RS1
        call    PARSEW
        call    FINDLN
        lbnz    UNDEF
        call    DRESET
        sw      ra,DREC
        lbr     XNEXT
RS1:    call    DRESET
        lbr     XNEXT
