; trans.inc - SIN COS ATN LOG EXP and the general case of ^.  Argument and result in FP1.
; Each reduces the argument to a small range and uses a short series there.
; Work bytes MX.. and POWX.. are in memlayout.inc.  RF carries addresses to F1LD/F2LD/F1ST.

; FP1 = polynomial at RF, of the variable in MX (Horner)
POLY:   lda     rf
        plo     rc
        ldp     ra,MCNT
        glo     rc
        str     ra
        sw      rf,MPTR
        call    F1LD
PLY1:   fop     F2LD,MX
        call    FMUL
        lw      rf,MPTR
        glo     rf
        adi     5
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        sw      rf,MPTR
        call    F2LD
        call    FADD
        ldp     ra,MCNT
        ldn     ra
        smi     1
        str     ra
        lbnz    PLY1
        rtn
; FP1 * P(FP1^2): the odd series
ODDPOLY: sw     rf,TMPW         ; the copies below use RF
        fop     F1ST,MY
        call    F1TO2
        call    FMUL
        fop     F1ST,MX
        lw      rf,TMPW
        call    POLY
        fop     F2LD,MY
        lbr     FMUL

; MX = MX - MN*c1 - MN*c2, c1 at RF and c2 the 5 bytes after it (Cody and Waite)
REDUCE: sw      rf,MPTR
        fop     F1LD,MN
        lw      rf,MPTR
        call    F2LD
        call    REDSUB
        fop     F1LD,MN
        lw      rf,MPTR
        glo     rf
        adi     5
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        call    F2LD
REDSUB: call    FMUL
        call    F1TO2
        fop     F1LD,MX
        call    FSUB
        fop     F1ST,MX
        rtn

; SIN, COS: n = nearest multiple of pi/2, r = x - n*pi/2, quadrant n mod 4 (+1 for COS)
FNSIN:  ldi     0
        lbr     TRIG
FNCOS:  ldi     1
TRIG:   plo     rc
        ldp     ra,MFL
        glo     rc
        str     ra
        ldp     ra,FP1
        ldn     ra
        smi     128+25          ; |x| >= 2^24: no precision left
        lbdf    ILLQ
        fop     F1ST,MX
        fop     F2LD,K2PI
        call    FMUL
        fop     F2LD,CHALF
        call    FADD
        call    FINT
        fop     F1ST,MN
        ldp     rf,KPIH1
        call    REDUCE
        fop     F1LD,MN         ; n - 4*INT(n/4)
        fop     F2LD,KQUART
        call    FMUL
        call    FINT
        fop     F2LD,KFOUR
        call    FMUL
        call    F1TO2
        fop     F1LD,MN
        call    FSUB
        call    FTOI
        ldp     ra,MFL
        glo     rf
        sex     ra
        add
        sex     rsp
        str     ra
        ani     1
        lbnz    TRCOS
        fop     F1LD,MX
        ldp     rf,PSIN
        call    ODDPOLY
        lbr     TRSGN
TRCOS:  fop     F1LD,MX
        call    F1TO2
        call    FMUL
        fop     F1ST,MX
        ldp     rf,PCOS
        call    POLY
TRSGN:  ldp     ra,MFL
        ldn     ra
        ani     2
        lbnz    FNEG
        rtn

; ATN: |x| > 1 uses pi/2 - ATN(1/x); above tan 15 deg uses pi/6 + ATN((x*r3-1)/(x+r3))
; MFL: 80h = negative argument, 1 = reciprocal taken, 2 = shifted by pi/6
FNATN:  ldp     ra,FP1+1
        ldn     ra
        ani     80h
        plo     rc
        ldn     ra
        ani     7Fh
        str     ra
        ldp     ra,MFL
        glo     rc
        str     ra
        fop     F2LD,CONE
        call    FCMP
        xri     2
        lbnz    AT1
        ldp     ra,MFL
        ldn     ra
        ori     1
        str     ra
        call    F1TO2
        fop     F1LD,CONE
        call    FDIV
AT1:    fop     F2LD,KT15
        call    FCMP
        xri     2
        lbnz    AT2
        ldp     ra,MFL
        ldn     ra
        ori     2
        str     ra
        fop     F1ST,MX
        fop     F2LD,KSQ3
        call    FADD
        fop     F1ST,MY
        fop     F1LD,MX
        fop     F2LD,KSQ3
        call    FMUL
        fop     F2LD,CONE
        call    FSUB
        fop     F2LD,MY
        call    FDIV
AT2:    ldp     rf,PATN
        call    ODDPOLY
        ldp     ra,MFL
        ldn     ra
        ani     2
        lbz     AT3
        fop     F2LD,KPI6
        call    FADD
AT3:    ldp     ra,MFL
        ldn     ra
        ani     1
        lbz     AT4
        call    F1TO2
        fop     F1LD,KPIH
        call    FSUB
AT4:    ldp     ra,MFL
        ldn     ra
        shl
        lbdf    FNEG            ; (leaves zero alone)
        rtn

; LOG (natural): x = m * 2^k with m in [r.5, r2); ln x = k ln2 + 2 atanh((m-1)/(m+1))
FNLOG:  ldp     ra,FP1
        ldn     ra
        lbz     ILLQ
        plo     rc              ; exponent byte
        inc     ra
        ldn     ra
        shl
        lbdf    ILLQ
        ldp     ra,MFL
        glo     rc
        str     ra
        ldp     ra,FP1
        ldi     128
        str     ra
        fop     F2LD,KSQH
        call    FCMP
        xri     1
        lbnz    LG1
        ldp     ra,FP1          ; small mantissa: double it, k one less
        ldi     129
        str     ra
        ldp     ra,MFL
        ldn     ra
        smi     1
        str     ra
LG1:    fop     F1ST,MY
        fop     F2LD,CONE
        call    FSUB
        fop     F1ST,MX
        fop     F1LD,MY
        fop     F2LD,CONE
        call    FADD
        call    F1TO2
        fop     F1LD,MX
        call    FDIV
        ldp     rf,PLOG
        call    ODDPOLY
        fop     F1ST,MY
        ldp     ra,MFL
        ldn     ra
        smi     128
        plo     rf
        ldi     0
        smbi    0               ; sign extend the borrow
        phi     rf
        call    ITOF
        fop     F2LD,KLN2
        call    FMUL
        fop     F2LD,MY
        lbr     FADD

; EXP: k = nearest x/ln2, r = x - k ln2, e^x = e^r * 2^k
FNEXP:  ldp     ra,FP1
        ldn     ra
        smi     128+8           ; |x| >= 128: certainly out of range
        lbnf    EX1
        inc     ra
        ldn     ra
        shl
        lbdf    FZERO1
        lbr     OVERR
EX1:    fop     F1ST,MX
        fop     F2LD,KL2E
        call    FMUL
        fop     F2LD,CHALF
        call    FADD
        call    FINT
        fop     F1ST,MN
        ldp     rf,KL21
        call    REDUCE
        ldp     rf,PEXP
        call    POLY
        fop     F1ST,MY
        fop     F1LD,MN
        call    FTOI
        sw      rf,TMPW
        fop     F1LD,MY
        lw      rf,TMPW
        ldp     ra,FP1          ; exponent byte + k
        ldn     ra
        str     rsp
        glo     rf
        add
        plo     rf
        ghi     rf
        adci    0
        lbz     EX2
        shl
        lbdf    FZERO1
        lbr     OVERR
EX2:    glo     rf
        lbz     FZERO1
        str     ra
        rtn

; ^ when repeated multiplication cannot do it: POWX ^ POWY
POWGEN: ldp     ra,POWX
        ldn     ra
        lbnz    PG1
        ldp     ra,POWY+1        ; 0 ^ y
        ldn     ra
        shl
        lbdf    DIVZ
        lbr     FZERO1
PG1:    ldp     ra,POWF
        ldi     0
        str     ra
        ldp     ra,POWX+1
        ldn     ra
        shl
        lbnf    PG2
        ldn     ra              ; negative base: whole exponents only
        ani     7Fh
        str     ra
        fop     F1LD,POWY
        call    FINT
        fop     F2LD,POWY
        call    FCMP
        lbnz    ILLQ
        fop     F1LD,POWY        ; odd if y - 2*INT(y/2) is not 0
        fop     F2LD,CHALF
        call    FMUL
        call    FINT
        fop     F2LD,KTWO
        call    FMUL
        call    F1TO2
        fop     F1LD,POWY
        call    FSUB
        ldp     ra,FP1
        ldn     ra
        lbz     PG2
        ldp     ra,POWF
        ldi     80h
        str     ra
PG2:    fop     F1LD,POWX
        call    FNLOG
        fop     F2LD,POWY
        call    FMUL
        lbz     PG3
        ldp     ra,POWY+1        ; y*ln x itself overflowed: its sign says which way
        ldn     ra
        str     rsp
        ldp     ra,POWX
        ldn     ra
        smi     129             ; DF clear: |x| < 1, ln x < 0
        lbdf    PG4
        ldn     rsp
        xri     80h
        str     rsp
PG4:    ldn     rsp
        shl
        lbdf    FZERO1
        lbr     OVERR
PG3:    call    FNEXP
        ldp     ra,POWF
        ldn     ra
        lbnz    FNEG
        rtn

; constants (generated: 5 byte FP, see numlib.inc)
K2PI:   db      080h,022h,0F9h,083h,06Eh
KPIH1:  db      081h,049h,00Fh,000h,000h
KPIH2:  db      071h,05Ah,0A2h,021h,069h
KPIH:   db      081h,049h,00Fh,0DAh,0A2h
KPI6:   db      080h,006h,00Ah,091h,0C1h
KSQ3:   db      081h,05Dh,0B3h,0D7h,043h
KT15:   db      07Fh,009h,030h,0A2h,0F5h
KSQH:   db      080h,035h,004h,0F3h,034h
KLN2:   db      080h,031h,072h,017h,0F8h
KL2E:   db      081h,038h,0AAh,03Bh,029h
KL21:   db      080h,031h,072h,000h,000h
KL22:   db      06Dh,03Fh,0BEh,08Eh,07Ch
KQUART: db      07Fh,000h,000h,000h,000h
KFOUR:  db      083h,000h,000h,000h,000h
KTWO:   db      082h,000h,000h,000h,000h
; polynomials: degree, then coefficients, highest first
PSIN:   db      5
        db      067h,0D7h,032h,02Bh,040h
        db      06Eh,038h,0EFh,01Dh,02Bh
        db      074h,0D0h,00Dh,000h,0D0h
        db      07Ah,008h,088h,088h,089h
        db      07Eh,0AAh,0AAh,0AAh,0ABh
        db      081h,000h,000h,000h,000h
PCOS:   db      6
        db      064h,00Fh,076h,0C7h,080h
        db      06Bh,093h,0F2h,07Dh,0BCh
        db      071h,050h,00Dh,000h,0D0h
        db      077h,0B6h,00Bh,060h,0B6h
        db      07Ch,02Ah,0AAh,0AAh,0ABh
        db      080h,080h,000h,000h,000h
        db      081h,000h,000h,000h,000h
PATN:   db      7
        db      07Dh,088h,088h,088h,089h
        db      07Dh,01Dh,089h,0D8h,09Eh
        db      07Dh,0BAh,02Eh,08Bh,0A3h
        db      07Dh,063h,08Eh,038h,0E4h
        db      07Eh,092h,049h,024h,092h
        db      07Eh,04Ch,0CCh,0CCh,0CDh
        db      07Fh,0AAh,0AAh,0AAh,0ABh
        db      081h,000h,000h,000h,000h
PLOG:   db      5
        db      07Eh,03Ah,02Eh,08Bh,0A3h
        db      07Eh,063h,08Eh,038h,0E4h
        db      07Fh,012h,049h,024h,092h
        db      07Fh,04Ch,0CCh,0CCh,0CDh
        db      080h,02Ah,0AAh,0AAh,0ABh
        db      082h,000h,000h,000h,000h
PEXP:   db      9
        db      06Eh,038h,0EFh,01Dh,02Bh
        db      071h,050h,00Dh,000h,0D0h
        db      074h,050h,00Dh,000h,0D0h
        db      077h,036h,00Bh,060h,0B6h
        db      07Ah,008h,088h,088h,089h
        db      07Ch,02Ah,0AAh,0AAh,0ABh
        db      07Eh,02Ah,0AAh,0AAh,0ABh
        db      080h,000h,000h,000h,000h
        db      081h,000h,000h,000h,000h
        db      081h,000h,000h,000h,000h
