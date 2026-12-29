; arrays.inc - DIM and array elements.  Included by basic.asm.
;
;  Arrays grow down from ARYTOP, towards the program, and never move.
;  Block: [size hi][size lo][id hi][id lo][n][size 1 hi,lo]..[size n][elements]
;  id is the address of the scalar with the same name, so A() and A$() differ.
;  Elements are 5 byte numbers or 3 byte string descriptors, last index fastest.

SUBERR: call    CONPUTS
        db      CR,LF,"?BAD SUBSCRIPT",0
        lbr     ERRTAIL
REDERR: call    CONPUTS
        db      CR,LF,"?REDIM'D ARRAY",0
        lbr     ERRTAIL

DODIM:  call    GETNAME
        call    SKIP
        xri     '('
        lbnz    SYNERR
        call    NAMESUBS
        call    FINDA
        lbz     REDERR
        ldp     r8,AUTOF
        ldi     0
        str     r8
        call    MKARR
        call    SKIP
        xri     ','
        lbnz    XNEXT
        inc     r7
        lbr     DODIM

; ARRREF: RF = scalar address, R7 at '('.  Returns RF = element, VTYPE set.
ARRREF: call    NAMESUBS
        call    FINDA
        lbz     AR1
        ldp     r8,AUTOF        ; first use: DIM it to 10
        ldi     1
        str     r8
        call    MKARR
AR1:    inc     rb
        inc     rb
        inc     rb
        inc     rb
        ldp     r8,ANDIM
        ldn     r8
        str     rsp
        lda     rb              ; dimensions of the array
        xor
        lbnz    SUBERR
        ldn     r8
        plo     r8              ; R8.0 = dimensions left
        ldp     ra,IDXBUF
        ldi     0
        phi     rd
        plo     rd              ; RD = element number
AR2:    lda     rb
        phi     rc
        lda     rb
        plo     rc              ; RC = size of this dimension
        inc     ra              ; index < size ?
        glo     rc
        str     rsp
        ldn     ra
        sm
        dec     ra
        ghi     rc
        str     rsp
        ldn     ra
        smb
        lbdf    SUBERR
        call    MUL16
        lda     ra
        phi     rf
        lda     ra
        plo     rf
        glo     rf
        str     rsp
        glo     rd
        add
        plo     rd
        ghi     rf
        str     rsp
        ghi     rd
        adc
        phi     rd
        dec     r8
        glo     r8
        lbnz    AR2
        ldp     r8,ATYPE        ; RF = data + number * (3 or 5)
        ldn     r8
        plo     rc
        ldp     r8,VTYPE
        glo     rc
        str     r8
        ghi     rb
        phi     rf
        glo     rb
        plo     rf
        ldi     5
        plo     r9
        glo     rc
        lbz     AR3
        ldi     3
        plo     r9
AR3:    glo     rd
        str     rsp
        glo     rf
        add
        plo     rf
        ghi     rd
        str     rsp
        ghi     rf
        adc
        phi     rf
        dec     r9
        glo     r9
        lbnz    AR3
        rtn

; NAMESUBS: RF = scalar address, R7 at '('.  Sets AID, ATYPE, ANDIM, IDXBUF.
;  Subscripts may use arrays themselves, so nothing is stored until they are done.
NAMESUBS: ghi   rf
        stxd
        glo     rf
        stxd
        ldp     r8,VTYPE
        ldn     r8
        stxd
        call    SUBS
        irx
        ldxa
        plo     rc
        ldxa
        plo     rf
        ldx
        phi     rf
        sw      rf,AID
        ldp     r8,ATYPE
        glo     rc
        str     r8
        rtn

; SUBS: parse "(e,e..)" into IDXBUF [hi][lo] and ANDIM
SUBS:   inc     r7
        ldi     0
        stxd                    ; count, with the values under it
SB1:    call    EEXPR
        call    FTOU
        lbnz    SUBERR
        lbdf    ILLQ
        irx
        ldx
        plo     rc
        smi     MAXDIM
        lbdf    SUBERR
        ghi     rf
        stxd
        glo     rf
        stxd
        glo     rc
        adi     1
        stxd
        call    SKIP
        xri     ','
        lbnz    SB2
        inc     r7
        lbr     SB1
SB2:    ldi     ')'
        call    EXPCH
        irx
        ldx
        plo     rc
        ldp     r8,ANDIM
        glo     rc
        str     r8
        ldp     ra,IDXBUF
        glo     rc
        shl
        str     rsp
        glo     ra
        add
        plo     ra              ; past the last one (same page)
SB3:    irx
        ldxa
        plo     rb
        ldx
        phi     rb
        dec     ra
        glo     rb
        str     ra
        dec     ra
        ghi     rb
        str     ra
        dec     rc
        glo     rc
        lbnz    SB3
        rtn

; FINDA: D = 0 and RB = block of array AID, else D = 1
FINDA:  lw      rb,ARYBOT
ARFA1:    ghi     rb
        smi     ARYTOP>>8
        lbdf    FANO
        lw      ra,AID
        inc     rb
        inc     rb
        ghi     ra
        str     rsp
        lda     rb
        xor
        lbnz    ARFA2
        glo     ra
        str     rsp
        ldn     rb
        xor
        lbnz    ARFA2
        dec     rb
        dec     rb
        dec     rb
        ldi     0
        rtn
ARFA2:    dec     rb
        dec     rb
        dec     rb
        lda     rb
        phi     rc
        ldn     rb
        plo     rc
        dec     rb
        glo     rc
        str     rsp
        glo     rb
        add
        plo     rb
        ghi     rc
        str     rsp
        ghi     rb
        adc
        phi     rb
        lbr     ARFA1
FANO:   ldi     1
        rtn

; MUL16: RD = RD * RC (unsigned); ?OUT OF MEMORY past 65535.  Uses RF, R9.0
MUL16:  ldi     0
        phi     rf
        plo     rf
        ldi     16
        plo     r9
ML1:    glo     rf
        shl
        plo     rf
        ghi     rf
        shlc
        phi     rf
        lbdf    OMERR
        glo     rc
        shl
        plo     rc
        ghi     rc
        shlc
        phi     rc
        lbnf    ML2
        glo     rd
        str     rsp
        glo     rf
        add
        plo     rf
        ghi     rd
        str     rsp
        ghi     rf
        adc
        phi     rf
        lbdf    OMERR
ML2:    dec     r9
        glo     r9
        lbnz    ML1
        ghi     rf
        phi     rd
        glo     rf
        plo     rd
        rtn

; MKARR: build array AID from ANDIM / IDXBUF / AUTOF; returns RB = block
MKARR:  ldp     r8,ANDIM
        ldn     r8
        plo     r8              ; R8.0 = dimensions left
        ldp     ra,IDXBUF
        ldp     rb,SIZB
        ldi     0
        phi     rd
        ldi     1
        plo     rd              ; RD = element count
MK1:    ldp     r9,AUTOF
        ldn     r9
        lbz     MK2
        ldi     0
        phi     rc
        ldi     11
        plo     rc
        lbr     MK3
MK2:    lda     ra              ; size = subscript + 1
        phi     rc
        lda     ra
        plo     rc
        inc     rc
MK3:    ghi     rc
        str     rb
        inc     rb
        glo     rc
        str     rb
        inc     rb
        call    MUL16
        dec     r8
        glo     r8
        lbnz    MK1
        ldp     r9,ATYPE
        ldn     r9
        lbz     MK4
        ldi     3
        lskp
MK4:    ldi     5
        plo     rc
        ldi     0
        phi     rc
        call    MUL16
        ldp     r9,ANDIM
        ldn     r9
        shl
        adi     5               ; header
        str     rsp
        glo     rd
        add
        plo     rd
        ghi     rd
        adci    0
        phi     rd
        lbdf    OMERR
        sw      rd,ATOT
        call    ROOMA
        lbnf    OMERR
MK5:    sw      rf,ARYBOT
        ghi     rf
        phi     rb
        glo     rf
        plo     rb
        lw      rc,ATOT
MK6:    ldi     0
        str     rf
        inc     rf
        dec     rc
        ghi     rc
        lbnz    MK6
        glo     rc
        lbnz    MK6
        lw      rc,ATOT
        ghi     rc
        str     rb
        inc     rb
        glo     rc
        str     rb
        inc     rb
        lw      rc,AID
        ghi     rc
        str     rb
        inc     rb
        glo     rc
        str     rb
        inc     rb
        ldp     r9,ANDIM
        ldn     r9
        str     rb
        inc     rb
        shl
        plo     r9
        ldp     ra,SIZB
MK7:    lda     ra
        str     rb
        inc     rb
        dec     r9
        glo     r9
        lbnz    MK7
        lw      rb,ARYBOT
        rtn

; ROOMA: RF = ARYBOT - ATOT; DF = 1 when that is still above the program
ROOMA:  lw      ra,ARYBOT
        lw      rd,ATOT
        glo     rd
        str     rsp
        glo     ra
        sm
        plo     rf
        ghi     rd
        str     rsp
        ghi     ra
        smb
        phi     rf
        lbnf    RA0
        lw      ra,PEND         ; DF = RF >= PEND+2
        glo     ra
        adi     2
        plo     ra
        ghi     ra
        adci    0
        phi     ra
        glo     ra
        str     rsp
        glo     rf
        sm
        ghi     ra
        str     rsp
        ghi     rf
        smb
RA0:    rtn
