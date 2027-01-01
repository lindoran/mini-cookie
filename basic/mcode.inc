; mcode.inc - machine code:  CALL addr[,arg]  and  USR(addr[,arg])
;  The routine is entered by SCRT call (P = 3, X = 2) with RF = arg (0 if none)
;  and returns with SEP R5 (RTN); USR's value is RF as a signed 16 bit number.
;  What it must keep is listed in entry.inc.  BASIC saves R7 and R1 itself.

DOCALL: call    MCALL
        lbr     XNEXT

FNUSR:  inc     r7
        ldi     '('
        call    EXPCH
        call    MCALL
        ldi     ')'
        call    EXPCH           ; keeps RF
        lbr     ITOF

; MCALL: R7 at addr[,arg].  Runs the routine; returns its RF.
MCALL:  call    EEXPR
        call    FTOU
        lbnz    ILLQ
        lbdf    ILLQ            ; address 0..65535
        ghi     rf
        stxd                    ; on the stack: arg may itself use USR
        glo     rf
        stxd
        call    SKIP
        xri     ','
        lbnz    MC1
        inc     r7
        call    EEXPR
        call    FTOU            ; arg -32768..65535
        lbnz    ILLQ
        lbnf    MC2
        ghi     rf              ; negative: the size is at most 8000h
        smi     80h
        lbnf    MCNEG
        lbnz    ILLQ
        glo     rf
        lbnz    ILLQ
MCNEG:  glo     rf
        sdi     0
        plo     rf
        ghi     rf
        sdbi    0
        phi     rf
        lbr     MC2
MC1:    ldi     0
        phi     rf
        plo     rf
MC2:    irx                     ; TRAMP = LBR addr
        ldxa
        plo     rc
        ldx
        phi     rc
        ldp     ra,TRAMP
        ldi     0C0h
        str     ra
        inc     ra
        ghi     rc
        str     ra
        inc     ra
        glo     rc
        str     ra
        ghi     r7
        stxd
        glo     r7
        stxd
        ghi     r1              ; keys seen while sending (break): not the routine's
        stxd
        glo     r1
        stxd
        call    TRAMP
        irx
        ldxa
        plo     r1
        ldxa
        phi     r1
        ldxa
        plo     r7
        ldx
        phi     r7
        rtn
