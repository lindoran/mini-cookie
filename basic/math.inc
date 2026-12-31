; math.inc - RND and SQR.  Argument and result in FP1.

; SQR: Newton's method, y = (y + x/y) / 2.  The first guess halves the exponent,
; which is within a factor of 2, so five steps reach full precision.
FNSQR:  ldp     ra,FP1
        ldn     ra
        lbz     SQRX            ; SQR(0) = 0
        inc     ra
        ldn     ra
        shl
        lbdf    ILLQ            ; negative
        ldp     rf,SQX
        call    F1ST
        ldp     rf,TMPF         ; guess: same mantissa, half the exponent
        call    F1ST
        ldp     ra,TMPF
        ldn     ra
        shr
        adi     64
        str     ra
        ldp     ra,POWN
        ldi     5
        str     ra
SQR1:   ldp     rf,SQX
        call    F1LD
        ldp     rf,TMPF
        call    F2LD
        call    FDIV            ; x / y
        ldp     rf,TMPF
        call    F2LD
        call    FADD            ; + y
        ldp     ra,FP1          ; / 2
        ldn     ra
        smi     1
        str     ra
        ldp     rf,TMPF
        call    F1ST
        ldp     ra,POWN
        ldn     ra
        smi     1
        str     ra
        lbnz    SQR1
SQRX:   rtn

; RND(x): x > 0 next number, 0 <= result < 1 (never 0); x = 0 the last one again;
; x < 0 starts a new sequence that depends on x.  Generator: xorshift32 (13,17,5).
FNRND:  ldp     ra,FP1
        ldn     ra
        lbz     RNDVAL
        inc     ra
        ldn     ra
        shl
        lbnf    RNDNXT
        ldp     ra,FP1          ; seed = the 4 mantissa bytes (sign bit set, so not 0),
        ldp     rb,RNDSEED        ; with the exponent mixed into the low one
        inc     ra
        lda     ra
        str     rb
        inc     rb
        lda     ra
        str     rb
        inc     rb
        lda     ra
        str     rb
        inc     rb
        ldp     r8,FP1
        sex     r8
        ldn     ra
        xor
        sex     rsp
        str     rb
        call    XSHIFT          ; spread neighbouring seeds apart
        call    XSHIFT
        call    XSHIFT
RNDNXT: call    XSHIFT
RNDVAL: ldp     ra,RNDSEED        ; FP1 = state / 2^32
        ldp     rb,FP1
        ldi     128
        str     rb
        inc     rb
        ldi     4
        plo     rc
RNV1:   lda     ra
        str     rb
        inc     rb
        dec     rc
        glo     rc
        lbnz    RNV1
RNV2:   ldp     ra,FP1+1        ; normalise: top mantissa bit set
        ldn     ra
        shl
        lbdf    RNV3
        ldp     ra,FP1+4
        ldn     ra
        shl
        str     ra
        dec     ra
        ldn     ra
        shlc
        str     ra
        dec     ra
        ldn     ra
        shlc
        str     ra
        dec     ra
        ldn     ra
        shlc
        str     ra
        ldp     ra,FP1
        ldn     ra
        smi     1
        str     ra
        lbr     RNV2
RNV3:   ldn     ra              ; that bit is implied; its place holds the sign (+)
        ani     7Fh
        str     ra
        rtn

; one step of the generator
XSHIFT: ldi     13
        call    XSL
        ldi     17
        call    XSR
        ldi     5               ; fall into XSL
; state ^= state << D
XSL:    plo     rc
        call    XCOPY
XSL1:   ldp     ra,RNDTMP+3
        ldn     ra
        shl
        str     ra
        dec     ra
        ldn     ra
        shlc
        str     ra
        dec     ra
        ldn     ra
        shlc
        str     ra
        dec     ra
        ldn     ra
        shlc
        str     ra
        dec     rc
        glo     rc
        lbnz    XSL1
        lbr     XMIX
; state ^= state >> D
XSR:    plo     rc
        call    XCOPY
XSR1:   ldp     ra,RNDTMP
        ldn     ra
        shr
        str     ra
        inc     ra
        ldn     ra
        shrc
        str     ra
        inc     ra
        ldn     ra
        shrc
        str     ra
        inc     ra
        ldn     ra
        shrc
        str     ra
        dec     rc
        glo     rc
        lbnz    XSR1
XMIX:   ldp     ra,RNDSEED        ; state ^= scratch
        ldp     rb,RNDTMP
        ldi     4
        plo     rc
        sex     ra
XMX1:   lda     rb
        xor
        str     ra
        inc     ra
        dec     rc
        glo     rc
        lbnz    XMX1
        sex     rsp
        rtn
XCOPY:  ldp     ra,RNDSEED
        ldp     rb,RNDTMP
        glo     rc              ; MOV5 would copy 5 and use RC
        stxd
        ldi     4
        plo     rc
XCP1:   lda     ra
        str     rb
        inc     rb
        dec     rc
        glo     rc
        lbnz    XCP1
        irx
        ldx
        plo     rc
        rtn
