; fpmath.inc - 40 bit floating point (8 bit exponent bias 128, 32 bit mantissa,
; sign in the mantissa MSB; exponent 0 = zero). FP1 = FP1 op FP2.
; D = 0 ok, 1 overflow, 2 divide by zero. Uses R8, R10-R13.
MW      equ     0BD40h
FP1     equ     MW+0
FP2     equ     MW+8
XS      equ     MW+16           ; unpacked: sign, exp, 4 mantissa, guard
XE      equ     MW+17
XM      equ     MW+18
XG      equ     MW+22
YS      equ     MW+24
YE      equ     MW+25
YM      equ     MW+26
MM      equ     MW+32           ; 5 bytes: multiplicand / remainder

at      macro   reg,addr        ; point reg at addr inside the MW page
        ldi     (addr)&0FFh
        plo     reg
        endm

        org     1300h

FSETUP: ldi     MW>>8
        phi     10
        phi     11
        phi     13
        at      10,FP1
        at      11,XS
        ldi     2
        plo     12
FU1:    inc     10
        ldn     10
        ani     80h
        str     11
        inc     11
        dec     10
        lda     10
        str     11
        inc     11
        lda     10
        ori     80h
        str     11
        inc     11
        lda     10
        str     11
        inc     11
        lda     10
        str     11
        inc     11
        lda     10
        str     11
        inc     11
        ldi     0
        str     11
        at      10,FP2
        at      11,YS
        dec     12
        glo     12
        lbnz    FU1
        rtn

FSUB:   call    FSETUP
        at      10,YS
        ldn     10
        xri     80h
        str     10
        lbr     FADD1

FADD:   call    FSETUP
FADD1:  at      10,YE
        ldn     10
        lbz     FPACK
        at      10,XE
        ldn     10
        lbz     FTAKEY
        at      11,YE
        sex     11
        ldn     10              ; reload: 'at' used D
        sm                      ; XE - YE
        lbdf    FA2
        at      10,XS           ; swap so X has the larger exponent
        at      11,YS
        ldi     7
        plo     12
FA1:    ldn     10
        phi     12
        ldn     11
        str     10
        ghi     12
        str     11
        inc     10
        inc     11
        dec     12
        glo     12
        lbnz    FA1
        at      10,XE
        at      11,YE
        sex     11
        ldn     10
        sm
FA2:    sex     rSP
        plo     12              ; shift count
        smi     40
        lbdf    FPACK
FA3:    glo     12
        lbz     FA4
        at      11,YM
        ldn     11
        shr
        str     11
        inc     11
        ldn     11
        shrc
        str     11
        inc     11
        ldn     11
        shrc
        str     11
        inc     11
        ldn     11
        shrc
        str     11
        inc     11
        ldn     11
        shrc
        str     11
        inc     11
        dec     12
        lbr     FA3
FA4:    at      10,YS           ; 'at' uses D: both pointers first
        at      11,XS
        ldn     10
        sex     11
        xor
        sex     rSP
        lbnz    FA6
        at      10,XG
        at      11,YM+4
        sex     11
        ldn     10
        add
        str     10
        dec     10
        dec     11
        ldn     10
        adc
        str     10
        dec     10
        dec     11
        ldn     10
        adc
        str     10
        dec     10
        dec     11
        ldn     10
        adc
        str     10
        dec     10
        dec     11
        ldn     10
        adc
        str     10
        dec     10
        dec     11
        sex     rSP
        lbnf    FROUND
        at      10,XM
        ldn     10
        shrc
        str     10
        inc     10
        ldn     10
        shrc
        str     10
        inc     10
        ldn     10
        shrc
        str     10
        inc     10
        ldn     10
        shrc
        str     10
        inc     10
        ldn     10
        shrc
        str     10
        inc     10
        lbr     FINCE

FA6:    at      10,XG
        at      11,YM+4
        sex     11
        ldn     10
        sm
        str     10
        dec     10
        dec     11
        ldn     10
        smb
        str     10
        dec     10
        dec     11
        ldn     10
        smb
        str     10
        dec     10
        dec     11
        ldn     10
        smb
        str     10
        dec     10
        dec     11
        ldn     10
        smb
        str     10
        dec     10
        dec     11
        sex     rSP
        lbdf    FNORM
        at      10,XG           ; went negative: negate, flip the sign
        ldn     10
        sdi     0
        str     10
        dec     10
        ldn     10
        sdbi    0
        str     10
        dec     10
        ldn     10
        sdbi    0
        str     10
        dec     10
        ldn     10
        sdbi    0
        str     10
        dec     10
        ldn     10
        sdbi    0
        str     10
        dec     10
        dec     10              ; XS
        ldn     10
        xri     80h
        str     10

FNORM:  at      10,XM
        sex     10
        ldxa
        or
        inc     10
        or
        inc     10
        or
        inc     10
        or
        sex     rSP
        lbz     FZERO
FN1:    at      10,XM
        ldn     10
        shl
        lbdf    FROUND
        at      10,XG
        ldn     10
        shl
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        at      10,XE
        ldn     10
        smi     1
        str     10
        lbnz    FN1
        lbr     FZERO

FROUND: at      10,XG
        ldn     10
        shl
        lbnf    FPACK
        dec     10
        ldn     10
        adi     1
        str     10
        dec     10
        ldn     10
        adci    0
        str     10
        dec     10
        ldn     10
        adci    0
        str     10
        dec     10
        ldn     10
        adci    0
        str     10
        dec     10
        lbnf    FPACK
        inc     10
        ldi     80h
        str     10
FINCE:  at      10,XE
        ldn     10
        adi     1
        str     10
        lbz     FOVER
        lbr     FROUND2
FROUND2:
FPACK:  at      10,XE
        at      11,FP1
        lda     10              ; exponent
        str     11
        inc     11
        dec     10
        dec     10
        lda     10              ; sign
        inc     10
        sex     10
        phi     12
        ldn     10
        ani     7Fh
        str     11
        ghi     12
        sex     11
        or
        str     11
        sex     rSP
        inc     10
        inc     11
        lda     10
        str     11
        inc     11
        lda     10
        str     11
        inc     11
        ldn     10
        str     11
        ldi     0
        rtn
FTAKEY: at      10,YS
        at      11,XS
        ldi     7
        plo     12
FT1:    lda     10
        str     11
        inc     11
        dec     12
        glo     12
        lbnz    FT1
        lbr     FPACK
FZERO:  at      10,FP1
        ldi     5
        plo     12
FZ1:    ldi     0
        str     10
        inc     10
        dec     12
        glo     12
        lbnz    FZ1
        rtn
FOVER:  ldi     1
        rtn
FDIV0:  ldi     2
        rtn

; sign of the result for * and /
FSIGN:  at      10,YS
        at      11,XS
        ldn     10
        sex     11
        xor
        str     11
        sex     rSP
        rtn

FMUL:   call    FSETUP
        at      10,XE
        ldn     10
        lbz     FZERO
        at      11,YE
        ldn     11
        lbz     FZERO
        sex     11
        ldn     10
        add
        sex     rSP
        lbnf    FM0
        smi     80h
        lbdf    FOVER
        lbr     FM1
FM0:    smi     80h
        lbnf    FZERO
        lbz     FZERO
FM1:    str     10              ; XE
        call    FSIGN
        at      10,XM           ; move X mantissa to MM, clear X
        at      11,MM
        ldi     4
        plo     12
FM2:    ldn     10
        str     11
        ldi     0
        str     10
        inc     10
        inc     11
        dec     12
        glo     12
        lbnz    FM2
        ldi     32
        plo     12
FM3:    at      11,YM
        ldn     11
        shr
        str     11
        inc     11
        ldn     11
        shrc
        str     11
        inc     11
        ldn     11
        shrc
        str     11
        inc     11
        ldn     11
        shrc
        str     11
        inc     11
        lbnf    FM4
        at      10,XM+3
        at      11,MM+3
        sex     11
        ldn     10
        add
        str     10
        dec     10
        dec     11
        ldn     10
        adc
        str     10
        dec     10
        dec     11
        ldn     10
        adc
        str     10
        dec     10
        dec     11
        ldn     10
        adc
        str     10
        dec     10
        dec     11
        sex     rSP
FM4:    at      10,XM
        ldn     10
        shrc
        str     10
        inc     10
        ldn     10
        shrc
        str     10
        inc     10
        ldn     10
        shrc
        str     10
        inc     10
        ldn     10
        shrc
        str     10
        inc     10
        ldn     10
        shrc
        str     10
        inc     10
        dec     12
        glo     12
        lbnz    FM3
        lbr     FNORM

FDIV:   call    FSETUP
        at      11,YE
        ldn     11
        lbz     FDIV0
        at      10,XE
        ldn     10
        lbz     FZERO
        sex     11
        sm                      ; XE - YE
        sex     rSP
        lbnf    FD0
        adi     129
        lbdf    FOVER
        lbr     FD1X
FD0:    smi     127
        lbnf    FZERO
        lbz     FZERO
FD1X:   str     10
        call    FSIGN
        at      10,XM
        at      11,MM
        ldi     0
        str     11
        inc     11
        ldi     4
        plo     12
FD2X:   lda     10
        str     11
        inc     11
        dec     12
        glo     12
        lbnz    FD2X
        ldi     40
        plo     12
FD3X:   at      10,MM+4
        at      11,YM+3
        sex     11
        ldn     10
        sm
        str     10
        dec     10
        dec     11
        ldn     10
        smb
        str     10
        dec     10
        dec     11
        ldn     10
        smb
        str     10
        dec     10
        dec     11
        ldn     10
        smb
        str     10
        dec     10
        dec     11
        ldn     10
        smbi    0
        str     10
        lbdf    FD4X
        at      10,MM+4         ; did not fit: add it back
        at      11,YM+3
        ldn     10
        add
        str     10
        dec     10
        dec     11
        ldn     10
        adc
        str     10
        dec     10
        dec     11
        ldn     10
        adc
        str     10
        dec     10
        dec     11
        ldn     10
        adc
        str     10
        dec     10
        dec     11
        ldn     10
        adci    0
        str     10
        ldi     0
        lbr     FD5X
FD4X:   ldi     1
FD5X:   sex     rSP
        shr                     ; DF = quotient bit
        at      10,XG
        ldn     10
        shlc
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        at      10,MM+4
        ldn     10
        shl
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        ldn     10
        shlc
        str     10
        dec     10
        dec     12
        glo     12
        lbnz    FD3X
        lbr     FNORM
