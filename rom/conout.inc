; conout.inc - send the character in D: the body of CONOUT, without the return.
; Cycle counted, short branches: include it once, inside one page.  Clobbers D, R9;
; counts received activity in R1.  console.inc (ROM) makes CONOUT from it; basic.asm
; uses it to say that the ROM is too old, when there is no CONOUT to call.
        plo     r9
        ldi     8
        phi     r9
        req                     ; start bit
        b3      K_PQ1             ; RX poll
        br      K_PQ1X
K_PQ1:    inc     r1
K_PQ1X:   sex     rsp
        glo     re
        smi     5
K_PT1:    smi     1
        bnz     K_PT1
K_PBIT:   glo     r9
        shr
        plo     r9
        bdf     K_PONE
        req
        br      K_PJOIN
K_PONE:   seq
        sex     rsp
K_PJOIN:  b3      K_PQ2
        br      K_PQ2X
K_PQ2:    inc     r1
K_PQ2X:   glo     re
        smi     7
K_PT2:    smi     1
        bnz     K_PT2
        ghi     r9
        smi     1
        phi     r9
        bnz     K_PBIT
        sex     rsp
        sex     rsp
        sex     rsp
        sex     rsp
        seq                     ; stop bit
        b3      K_PQ3
        br      K_PQ3X
K_PQ3:    inc     r1
K_PQ3X:   glo     re
        smi     5
K_PT3:    smi     1
        bnz     K_PT3
