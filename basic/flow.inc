; flow.inc - ON..GOTO / ON..GOSUB.  Included by basic.asm.  (IF..ELSE is with DOIF, RUN "name" with DORUN.)
;  ON n GOTO a,b,c: n is truncated; 1 takes a, 2 takes b.  0 or past the end of the
;  list goes on with the next statement; negative or over 255 is an error.
;  RC.1 = GOTO/GOSUB token, RC.0 = entries still to count, RB = chosen line,
;  RD.1 = a line was chosen.  (PARSEW leaves RB, RC and RD.1 alone.)

DOON:   call    EEXPR
        call    FTOI
        lbnz    ILLQ
        ghi     rf
        lbnz    ILLQ
        glo     rf
        plo     rc
        ldi     0
        phi     rd
        call    SKIP
        phi     rc
        xri     T_GOTO
        lbz     ON1
        ghi     rc
        xri     T_GOSUB
        lbnz    SYNERR
ON1:    inc     r7
ONL:    call    SKIP
        smi     '0'
        lbnf    SYNERR
        smi     10
        lbdf    SYNERR
        call    PARSEW
        glo     rc
        lbz     ON2             ; n was 0, or the line is already chosen
        dec     rc
        glo     rc
        lbnz    ON2
        ghi     rf
        phi     rb
        glo     rf
        plo     rb
        ldi     1
        phi     rd
ON2:    call    SKIP            ; read the whole list: GOSUB returns after it
        xri     ','
        lbnz    ON3
        inc     r7
        lbr     ONL
ON3:    ghi     rd
        lbz     XNEXT
        ghi     rb
        phi     rf
        glo     rb
        plo     rf
        ghi     rc
        xri     T_GOTO
        lbz     GOTOLN
        lbr     GOSUBLN
