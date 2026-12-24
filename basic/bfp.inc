; ============================================================================
;  bfp.inc - number helpers for BASIC, on top of the ROM's FADD/FSUB/FMUL/FDIV
;  (fpmath.inc).  Format: 5 bytes, [exp][sign|m1][m2][m3][m4], exp 0 = zero,
;  value = (-1)^s * 0.1m1m2m3m4(binary) * 2^(exp-128).  This is the extended
;  Microsoft Binary Format SE BASIC uses, so BASIC data files stay compatible.
;
;  Everything here may clobber R8-RD, RF and D.  R7 (text pointer), R2 (stack,
;  X = 2), R4-R6 and RE.0 are preserved.  The ROM FP routines work on FP1 and
;  FP2 (BD40 / BD48); results come back in FP1.
; ============================================================================

; ---- ROM vectors ------------------------------------------------------------
V_PUTC  equ     0010h
V_GETC  equ     0013h
V_PHEX2 equ     0016h
V_PUTS  equ     0019h
V_CRLF  equ     001Ch
V_WARM  equ     001Fh
V_FADD  equ     0031h
V_FSUB  equ     0034h
V_FMUL  equ     0037h
V_FDIV  equ     003Ah

FP1     equ     0BD40h
FP2     equ     0BD48h

ldp     macro   reg,addr
        ldi     (addr)>>8
        phi     reg
        ldi     (addr)&0FFh
        plo     reg
        endm

; ---- workspace (fixed RAM, chip A) --------------------------------------------
BV      equ     0B800h
ACC     equ     BV+00h          ; 5  accumulator for ATOF
N32     equ     BV+05h          ; 4  big endian 32 bit work value
DIGS    equ     BV+09h          ; 10 decimal digits, most significant first
KEXP    equ     BV+13h          ; decimal exponent bookkeeping (signed byte)
SGNF    equ     BV+14h          ; sign flag (00 / 80)
NDIG    equ     BV+15h          ; number of significant digits
IDX     equ     BV+16h          ; loop index
EXPV    equ     BV+17h          ; E exponent (signed byte)
NETV    equ     BV+18h          ; net power of ten (signed byte)
DGT     equ     BV+19h          ; digit being accumulated
FLG     equ     BV+1Ah          ; scratch flags
SAVTP   equ     BV+1Bh          ; 2  saved text pointer
OBUF    equ     BV+20h          ; 24  number text under construction
TMPF    equ     BV+38h          ; 5   scratch FP value

; ---- constants -----------------------------------------------------------------
C10:    db      84h,20h,00h,00h,00h
C1E9:   db      9Eh,6Eh,6Bh,28h,00h
C1E8:   db      9Bh,3Eh,0BCh,20h,00h
CHALF:  db      80h,00h,00h,00h,00h
CNEG1:  db      81h,80h,00h,00h,00h
CONE:   db      81h,00h,00h,00h,00h
DIGT:   db      00h,00h,00h,00h,00h     ; 0
        db      81h,00h,00h,00h,00h     ; 1
        db      82h,00h,00h,00h,00h     ; 2
        db      82h,40h,00h,00h,00h     ; 3
        db      83h,00h,00h,00h,00h     ; 4
        db      83h,20h,00h,00h,00h     ; 5
        db      83h,40h,00h,00h,00h     ; 6
        db      83h,60h,00h,00h,00h     ; 7
        db      84h,00h,00h,00h,00h     ; 8
        db      84h,10h,00h,00h,00h     ; 9

; ---- copy helpers: RF = address ----------------------------------------------
MOV5:   ldi     5               ; RA -> RB, 5 bytes
        plo     rc
M5L:    lda     ra
        str     rb
        inc     rb
        dec     rc
        glo     rc
        lbnz    M5L
        rtn

F1LD:   ghi     rf              ; FP1 = M(RF)
        phi     ra
        glo     rf
        plo     ra
        ldp     rb,FP1
        lbr     MOV5
F2LD:   ghi     rf              ; FP2 = M(RF)
        phi     ra
        glo     rf
        plo     ra
        ldp     rb,FP2
        lbr     MOV5
F1ST:   ghi     rf              ; M(RF) = FP1
        phi     rb
        glo     rf
        plo     rb
        ldp     ra,FP1
        lbr     MOV5
F2ST:   ghi     rf              ; M(RF) = FP2
        phi     rb
        glo     rf
        plo     rb
        ldp     ra,FP2
        lbr     MOV5
F1TO2:  ldp     ra,FP1
        ldp     rb,FP2
        lbr     MOV5

FZERO1: ldp     ra,FP1          ; FP1 = 0
        ldi     0
        str     ra
        inc     ra
        str     ra
        inc     ra
        str     ra
        inc     ra
        str     ra
        inc     ra
        str     ra
        rtn

; ---- FNEG: FP1 = -FP1 ----------------------------------------------------------
FNEG:   ldp     ra,FP1
        ldn     ra
        lbz     FNEGX
        inc     ra
        ldn     ra
        xri     80h
        str     ra
FNEGX:  rtn

; ---- ITOF: FP1 = signed 16 bit RF --------------------------------------------------
ITOU:   ldi     0               ; FP1 = unsigned 16 bit RF
        phi     rc
        lbr     IT1
ITOF:   ldi     0
        phi     rc              ; rc.1 = sign
        ghi     rf
        ani     80h
        lbz     IT1
        ldi     80h
        phi     rc
        glo     rf
        sdi     0
        plo     rf
        ghi     rf
        sdbi    0
        phi     rf
IT1:    ghi     rf
        lbnz    IT2
        glo     rf
        lbz     FZERO1
IT2:    ldi     0
        plo     rc              ; shift count
IT3:    ghi     rf
        ani     80h
        lbnz    IT4
        glo     rf
        shl
        plo     rf
        ghi     rf
        shlc
        phi     rf
        glo     rc
        adi     1
        plo     rc
        lbr     IT3
IT4:    ldp     ra,FP1
        ldi     144
        str     rsp
        glo     rc
        sd                      ; D = 144 - count (M(X) - D)
        str     ra
        inc     ra
        ghi     rf
        ani     7Fh
        str     rsp
        ghi     rc
        or
        str     ra
        inc     ra
        glo     rf
        str     ra
        inc     ra
        ldi     0
        str     ra
        inc     ra
        str     ra
        rtn

; ---- FTOU: RF = |trunc(FP1)|, DF = sign, D = 1 if |FP1| >= 65536 ----------------------
FTOU:   ldi     0
        phi     rf
        plo     rf
        ldp     ra,FP1
        lda     ra
        lbz     FTU0
        plo     rc              ; rc.0 = exponent
        smi     129
        lbnf    FTU0            ; |x| < 1
        glo     rc
        smi     145
        lbdf    FTUO            ; exponent > 144: too big
        lda     ra              ; sign | m1
        phi     rc              ; rc.1 = sign byte
        ori     80h
        phi     rf
        lda     ra
        plo     rf
        ldi     144
        str     rsp
        glo     rc
        sd                      ; D = 144 - e = shifts
        plo     rc
FTU1:   glo     rc
        lbz     FTU2
        ghi     rf
        shr
        phi     rf
        glo     rf
        shrc
        plo     rf
        dec     rc              ; only rc.0 matters; rc.1 is protected below
        lbr     FTU1
FTU2:   ghi     rc
        lbr     FTU3
FTU0:   ldp     ra,FP1+1
        ldn     ra
        lbr     FTU3
FTU3:   shl                     ; DF = sign
        ldi     0
        rtn
FTUO:   ldi     1
        rtn

; ---- FTOI: RF = trunc(FP1) as a two's complement 16 bit value; D = 1 on overflow --------
FTOI:   call    FTOU
        lbnz    FTIO
        lbnf    FTIP
        glo     rf              ; negative: negate
        sdi     0
        plo     rf
        ghi     rf
        sdbi    0
        phi     rf
FTIP:   ldi     0
        rtn
FTIO:   ldi     1
        rtn

; ---- FCMP: compare FP1 with FP2: D = 0 equal, 1 FP1 < FP2, 2 FP1 > FP2 ---------------------
FCMP:   ldp     ra,FP1
        ldp     rb,FP2
        ldn     ra
        lbnz    FC1
        ldn     rb
        lbz     FCEQ            ; both zero
        lbr     FC2             ; FP1 zero: sign of FP2 decides
FC1:    ldn     rb
        lbnz    FC3
FC2:    ldn     rb              ; one is zero: compare as 0 vs other
        lbz     FC2B
        ; FP1 = 0, FP2 != 0
        inc     rb
        ldn     rb
        ani     80h
        lbz     FCLT            ; 0 < positive
        lbr     FCGT
FC2B:   inc     ra              ; FP2 = 0, FP1 != 0
        ldn     ra
        ani     80h
        lbz     FCGT
        lbr     FCLT
FC3:    inc     ra
        inc     rb
        ldn     ra
        ani     80h
        phi     rc              ; rc.1 = sign of FP1
        ldn     rb
        ani     80h
        str     rsp
        ghi     rc
        xor
        lbz     FC4             ; same sign
        ghi     rc
        lbz     FCGT            ; FP1 positive, FP2 negative
        lbr     FCLT
FC4:    dec     ra
        dec     rb
        ldn     rb              ; compare exponents
        str     rsp
        ldn     ra
        sm                      ; D = FP1.e - FP2.e
        lbz     FC5
        lbnf    FCLTM           ; magnitude FP1 < FP2
        lbr     FCGTM
FC5:    inc     ra
        inc     rb
        ldn     ra
        ani     7Fh
        plo     rc
        ldn     rb
        ani     7Fh
        str     rsp
        glo     rc
        sm
        lbnz    FC6
        ldi     3               ; remaining 3 mantissa bytes
        plo     rc
FC5L:   inc     ra
        inc     rb
        ldn     rb
        str     rsp
        ldn     ra
        sm
        lbnz    FC6
        dec     rc
        glo     rc
        lbnz    FC5L
        lbr     FCEQ
FC6:    lbnf    FCLTM
FCGTM:  ghi     rc              ; magnitude FP1 > FP2: negative flips it
        lbnz    FCLT
        lbr     FCGT
FCLTM:  ghi     rc
        lbnz    FCGT
FCLT:   ldi     1
        rtn
FCGT:   ldi     2
        rtn
FCEQ:   ldi     0
        rtn

; ---- FINT: FP1 = floor(FP1) -----------------------------------------------------------------
FINT:   ldp     ra,FP1
        ldn     ra
        lbz     FINX
        smi     129
        lbnf    FIN0            ; |x| < 1
        ldn     ra
        smi     160
        lbdf    FINX            ; already an integer
        ldn     ra
        sdi     160             ; D = 160 - e = bits to clear (1..31)
        plo     rc              ; rc.0 = count
        ldi     0
        phi     rc              ; rc.1 = OR of the cleared bits
        ldp     ra,FP1+4
FINL:   glo     rc
        lbz     FIND
        smi     8
        lbnf    FINP            ; fewer than 8 bits left
        plo     rc
        ldn     ra
        str     rsp
        ghi     rc
        or
        phi     rc
        ldi     0
        str     ra
        dec     ra
        lbr     FINL
FINP:   ldi     0               ; build the mask of the low rc.0 bits in rd.0
        plo     rd
FPM:    glo     rd
        shl
        ori     1
        plo     rd
        dec     rc
        glo     rc
        lbnz    FPM
        ldn     ra
        str     rsp
        glo     rd
        and                     ; the bits being thrown away
        str     rsp
        ghi     rc
        or
        phi     rc
        glo     rd
        xri     0FFh
        str     rsp
        ldn     ra
        and
        str     ra
FIND:   ghi     rc              ; negative with a fraction: subtract 1 more
        lbz     FINX
        ldp     ra,FP1+1
        ldn     ra
        ani     80h
        lbz     FINX
        ldp     rf,CNEG1
        call    F2LD
        lbr     V_FADD
FINX:   rtn
FIN0:   ldp     ra,FP1+1        ; |x| < 1
        ldn     ra
        ani     80h
        lbz     FZERO1          ; positive: 0
        ldp     rf,CNEG1        ; negative: -1
        lbr     F1LD

; ---- ATOF: parse a number at (R7): digits [. digits] [E [+-] digits] -> FP1, R7 advanced ----------
;  Fast path: plain integers up to 65535 go through ITOF.  Anything else is accumulated in
;  floating point as one integer, then scaled once by 10^n (exact up to 10^13).
ATOF:   ghi     r7
        phi     rf              ; remember the start in case we need the slow path
        glo     r7
        plo     rf
        ldp     ra,SAVTP
        ghi     rf
        str     ra
        inc     ra
        glo     rf
        str     ra
        ldi     0
        phi     rf
        plo     rf              ; rf = value
        plo     rc              ; rc.0 = digit count
AF1:    ldn     r7
        smi     '0'
        lbnf    AFX
        smi     10
        lbdf    AFX
        adi     10
        plo     rd              ; rd.0 = digit
        ghi     rf              ; ra = rf
        phi     ra
        glo     rf
        plo     ra
        glo     ra              ; ra = ra * 2
        shl
        plo     ra
        ghi     ra
        shlc
        phi     ra
        lbdf    AFSLOW
        glo     ra              ; * 4
        shl
        plo     ra
        ghi     ra
        shlc
        phi     ra
        lbdf    AFSLOW
        glo     rf              ; + rf  = * 5
        str     rsp
        glo     ra
        add
        plo     ra
        ghi     rf
        str     rsp
        ghi     ra
        adc
        phi     ra
        lbdf    AFSLOW
        glo     ra              ; * 10
        shl
        plo     ra
        ghi     ra
        shlc
        phi     ra
        lbdf    AFSLOW
        glo     rd              ; + digit
        str     rsp
        glo     ra
        add
        plo     ra
        ghi     ra
        adci    0
        phi     ra
        lbdf    AFSLOW
        ghi     ra
        phi     rf
        glo     ra
        plo     rf
        inc     r7
        inc     rc
        lbr     AF1
AFX:    ldn     r7
        xri     '.'
        lbz     AFSLOW
        ldn     r7
        ani     0DFh            ; upper case
        xri     'E'
        lbz     AFSLOW
        glo     rc
        lbz     AFSLOW          ; no digits at all (e.g. ".5")
        lbr     ITOU

AFSLOW: ldp     ra,SAVTP        ; restart from the saved text pointer
        lda     ra
        phi     r7
        ldn     ra
        plo     r7
        ldp     ra,ACC          ; ACC = 0
        ldi     0
        str     ra
        inc     ra
        str     ra
        inc     ra
        str     ra
        inc     ra
        str     ra
        inc     ra
        str     ra
        ldp     ra,NETV
        ldi     0
        str     ra
AS1:    ldn     r7              ; integer digits
        smi     '0'
        lbnf    AS2
        smi     10
        lbdf    AS2
        adi     10
        call    ACCDIG
        inc     r7
        lbr     AS1
AS2:    ldn     r7
        xri     '.'
        lbnz    AS4
        inc     r7
AS3:    ldn     r7              ; fraction digits, each one counts as 10^-1
        smi     '0'
        lbnf    AS4
        smi     10
        lbdf    AS4
        adi     10
        call    ACCDIG
        inc     r7
        ldp     ra,NETV
        ldn     ra
        smi     1
        str     ra
        lbr     AS3
AS4:    ldn     r7
        ani     0DFh
        xri     'E'
        lbnz    AS7
        inc     r7
        ldp     ra,SGNF
        ldi     0
        str     ra
        ldn     r7
        xri     '-'
        lbnz    AS5
        ldi     80h
        str     ra
        inc     r7
        lbr     AS6
AS5:    ldn     r7
        xri     '+'
        lbnz    AS6
        inc     r7
AS6:    ldp     ra,EXPV
        ldi     0
        str     ra
AS6L:   ldn     r7
        smi     '0'
        lbnf    AS6D
        smi     10
        lbdf    AS6D
        adi     10
        plo     rc              ; digit
        ldp     ra,EXPV         ; EXPV = EXPV*10 + digit (clipped to 99)
        ldn     ra
        smi     10
        lbdf    AS6N            ; already >= 10: keep it as is, ignore more digits
        adi     10
        shl
        plo     rd              ; *2
        shl
        shl                     ; *8
        str     rsp
        glo     rd
        add                     ; *10
        str     rsp
        glo     rc
        add
        str     ra
AS6N:   inc     r7
        lbr     AS6L
AS6D:   ldp     ra,SGNF
        ldn     ra
        lbz     AS6P
        ldp     ra,EXPV
        ldn     ra
        sdi     0
        str     ra
AS6P:   ldp     ra,EXPV         ; NETV += EXPV
        ldn     ra
        str     rsp
        ldp     ra,NETV
        ldn     ra
        add
        str     ra
AS7:    ldp     rf,ACC
        call    F1LD
        ldp     ra,NETV
        ldn     ra
        lbz     ASDONE
        ani     80h
        lbnz    ASNEG
        ldp     ra,NETV         ; multiply by 10^net
        ldn     ra
        plo     rc
        lbr     ASPOW
ASNEG:  ldp     ra,NETV
        ldn     ra
        sdi     0
        plo     rc              ; -net
ASPOW:  ldp     ra,IDX          ; build 10^rc in ACC (FP1 holds the mantissa, so stash it first)
        glo     rc
        str     ra
        ldp     rf,TMPF
        call    F1ST            ; TMPF = value
        ldp     rf,CONE
        call    F1LD
ASP1:   ldp     ra,IDX
        ldn     ra
        lbz     ASP2
        smi     1
        str     ra
        ldp     rf,C10
        call    F2LD
        call    V_FMUL
        lbr     ASP1
ASP2:   call    F1TO2           ; FP2 = 10^n
        ldp     rf,TMPF
        call    F1LD            ; FP1 = value
        ldp     ra,NETV
        ldn     ra
        ani     80h
        lbnz    ASDIV
        call    V_FMUL
        rtn
ASDIV:  call    V_FDIV
        rtn
ASDONE: rtn

; ACCDIG: ACC = ACC * 10 + D
ACCDIG: plo     rd
        ldp     ra,DGT
        glo     rd
        str     ra
        ldp     rf,ACC
        call    F1LD
        ldp     rf,C10
        call    F2LD
        call    V_FMUL
        ldp     ra,DGT
        ldn     ra
        plo     rc              ; d
        shl
        shl
        str     rsp             ; 4d
        glo     rc
        add                     ; 5d
        adi     DIGT&0FFh
        plo     rf
        ldi     DIGT>>8
        adci    0
        phi     rf
        call    F2LD
        call    V_FADD
        ldp     rf,ACC
        lbr     F1ST

; ---- decimal output --------------------------------------------------------------------------------------
PCH:    lbr     OUTC            ; print D (OUTC is defined by the including program)

; ROWADDR: RF = address of scaling row number M(IDX)
ROWADDR: ldp     ra,IDX
        ldn     ra
        shl
        shl
        shl
        shl
        adi     SCT&0FFh
        plo     rf
        ldi     SCT>>8
        adci    0
        phi     rf
        rtn

SCT:
        db      8
        db      9Bh,3Eh,0BCh,20h,00h      ; 1e8
        db      84h,20h,00h,00h,00h      ; mul while below
        db      0B9h,31h,0A2h,0BCh,2Fh      ; div while at/above
        db      4
        db      8Eh,1Ch,40h,00h,00h      ; 1e4
        db      91h,43h,50h,00h,00h      ; mul while below
        db      0ACh,11h,84h,0E7h,2Ah      ; div while at/above
        db      2
        db      87h,48h,00h,00h,00h      ; 1e2
        db      98h,18h,96h,80h,00h      ; mul while below
        db      0A5h,3Ah,43h,0B7h,40h      ; div while at/above
        db      1
        db      84h,20h,00h,00h,00h      ; 1e1
        db      9Bh,3Eh,0BCh,20h,00h      ; mul while below
        db      9Eh,6Eh,6Bh,28h,00h      ; div while at/above

; DIV10: N32 = N32 / 10, D = remainder
DIV10:  ldi     0
        phi     rc              ; rc.1 = remainder
        ldi     32
        plo     rd
D10L:   ldp     ra,N32+3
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
        ghi     rc
        shlc                    ; r = r*2 + bit
        smi     10
        lbdf    D10Y
        adi     10
        phi     rc
        lbr     D10C
D10Y:   phi     rc
        ldp     ra,N32+3
        ldn     ra
        ori     1
        str     ra
D10C:   dec     rd
        glo     rd
        lbnz    D10L
        ghi     rc
        rtn

; N32LT: D = 1 if N32 < 1,000,000,000 (3B9ACA00)
N32LT:  ldp     ra,N32
        ldn     ra
        smi     3Bh
        lbnz    N3A
        inc     ra
        ldn     ra
        smi     9Ah
        lbnz    N3A
        inc     ra
        ldn     ra
        smi     0CAh
        lbnz    N3A
        ldi     0               ; 3B9ACAxx is never below 1e9
        rtn
N3A:    lbnf    N3LT
        ldi     0
        rtn
N3LT:   ldi     1
        rtn

; FTOL: N32 = mantissa of FP1 shifted right by 160-e (e = 129..160); D = 0 if exact (no bits lost)
FTOL:   ldp     ra,FP1
        lda     ra
        plo     rd              ; e
        ldp     rb,N32
        ldn     ra
        ori     80h
        str     rb
        inc     ra
        inc     rb
        lda     ra
        str     rb
        inc     rb
        lda     ra
        str     rb
        inc     rb
        ldn     ra
        str     rb
        ldi     160
        str     rsp
        glo     rd
        sd                      ; D = 160 - e
        plo     rc
        ldi     0
        phi     rc              ; rc.1 = OR of lost bits
FTL1:   glo     rc
        lbz     FTL2
        ldp     ra,N32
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
        ldi     0
        shlc                    ; D = bit shifted out
        str     rsp
        ghi     rc
        or
        phi     rc
        dec     rc
        lbr     FTL1
FTL2:   ghi     rc
        rtn

; DIGITS: expand N32 (< 2^32) into DIGS[0..8] (9 digits, MSD first), then NDIG = digits with trailing zeros stripped
; ---- FOUT: print FP1 as a BASIC number (sign or space first, no trailing space) ---------------------------------
FOUT:   ldp     ra,FP1
        ldn     ra
        lbnz    FO1
        ldi     ' '
        call    PCH
        ldi     '0'
        lbr     PCH
FO1:    inc     ra
        ldn     ra
        ani     80h
        plo     rd
        ldp     rb,SGNF
        glo     rd
        str     rb
        lbz     FO2
        ldn     ra              ; make FP1 positive (the caller's copy is its own)
        ani     7Fh
        str     ra
        ldi     '-'
        lbr     FO3
FO2:    ldi     ' '
FO3:    call    PCH
        ; integer fast path: 129 <= e <= 160, no fraction bits, value < 1e9
        ldp     ra,FP1
        ldn     ra
        smi     129
        lbnf    FOGEN
        ldn     ra
        smi     161
        lbdf    FOGEN
        call    FTOL
        lbnz    FOGEN
        call    N32LT
        lbz     FOGEN
        ldi     9
        plo     rf
        ldp     ra,KEXP
        ldi     8
        str     ra              ; E = 8 (pretend 9 digits; leading zeros are skipped below)
        lbr     FODIG
FOGEN:  ldp     ra,KEXP         ; general path: scale into [1e8, 1e9), k = power of ten removed
        ldi     0
        str     ra
        ldp     ra,IDX
        ldi     0
        str     ra
FDP1:   call    ROWADDR         ; division pass, p = 8,4,2,1
        glo     rf
        adi     11
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        call    F2LD            ; FP2 = divide-while-at-or-above threshold
        call    FCMP
        smi     1
        lbz     FDP2            ; FP1 < threshold: next row
        call    ROWADDR
        ldn     rf              ; p
        plo     rc
        ldp     ra,KEXP
        ldn     ra
        str     rsp
        glo     rc
        add
        str     ra              ; k += p
        glo     rf
        adi     1
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        call    F2LD
        call    V_FDIV
        lbr     FDP1
FDP2:   ldp     ra,IDX
        ldn     ra
        adi     1
        str     ra
        smi     4
        lbnz    FDP1
        ldp     ra,IDX
        ldi     0
        str     ra
FMP1:   call    ROWADDR         ; multiplication pass
        glo     rf
        adi     6
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        call    F2LD            ; FP2 = multiply-while-below threshold
        call    FCMP
        smi     1
        lbnz    FMP2            ; FP1 >= threshold: next row
        call    ROWADDR
        ldn     rf
        plo     rc
        glo     rc
        str     rsp
        ldp     ra,KEXP
        ldn     ra
        sm
        str     ra              ; k -= p
        glo     rf
        adi     1
        plo     rf
        ghi     rf
        adci    0
        phi     rf
        call    F2LD
        call    V_FMUL
        lbr     FMP1
FMP2:   ldp     ra,IDX
        ldn     ra
        adi     1
        str     ra
        smi     4
        lbnz    FMP1
FOG3:   ldp     rf,CHALF        ; round to nearest
        call    F2LD
        call    V_FADD
        call    FTOL
        call    N32LT
        lbnz    FOG4
        ldp     ra,N32          ; rounded up to 1e9: becomes 1e8, k+1
        ldi     05h
        str     ra
        inc     ra
        ldi     0F5h
        str     ra
        inc     ra
        ldi     0E1h
        str     ra
        inc     ra
        ldi     00h
        str     ra
        ldp     ra,KEXP
        ldn     ra
        adi     1
        str     ra
FOG4:   ldp     ra,KEXP
        ldn     ra
        adi     8
        str     ra              ; E = k + 8
FODIG:  ldp     ra,IDX          ; 9 digits, least significant first
        ldi     8
        str     ra
FOD1:   call    DIV10
        adi     '0'
        plo     rc
        ldp     ra,IDX
        ldn     ra
        adi     DIGS&0FFh
        plo     rb
        ldi     DIGS>>8
        adci    0
        phi     rb
        glo     rc
        str     rb
        ldn     ra
        lbz     FOD2
        smi     1
        str     ra
        lbr     FOD1
FOD2:   ldp     ra,NDIG         ; NDIG = 9 minus trailing zeros
        ldi     9
        str     ra
FOS1:   ldn     ra
        smi     1
        lbz     FOS2
        adi     DIGS&0FFh
        plo     rb
        ldi     DIGS>>8
        adci    0
        phi     rb
        ldn     rb
        xri     '0'
        lbnz    FOS2
        ldn     ra
        smi     1
        str     ra
        lbr     FOS1
FOS2:   ldp     rb,DIGS         ; skip leading zeros (fast path has them)
        ldi     0
        plo     rd
FOL1:   ldn     rb
        xri     '0'
        lbnz    FOL2
        inc     rb
        inc     rd
        lbr     FOL1
FOL2:   ldp     ra,KEXP         ; E = k - leading zeros, kept in rd.1
        glo     rd
        str     rsp
        ldn     ra
        sm
        phi     rd
        ldp     ra,NDIG         ; rc.0 = digits to show = NDIG - lz
        ldn     ra
        str     rsp
        glo     rd
        sd
        plo     rc
        ldp     ra,OBUF         ; build the text in OBUF (no calls in here, so registers are safe)
        ghi     rd
        shl
        lbdf    EMNEG
        ghi     rd
        smi     9
        lbdf    EMSCI
        ghi     rd              ; 0 <= E <= 8: E+1 integer digits
        adi     1
        plo     rd
EMI1:   glo     rd
        lbz     EMI3
        glo     rc
        lbz     EMI2
        lda     rb
        str     ra
        inc     ra
        dec     rc
        lbr     EMI4
EMI2:   ldi     '0'
        str     ra
        inc     ra
EMI4:   dec     rd
        lbr     EMI1
EMI3:   glo     rc
        lbz     EMEND
        ldi     '.'
        str     ra
        inc     ra
EMF:    glo     rc
        lbz     EMEND
        lda     rb
        str     ra
        inc     ra
        dec     rc
        lbr     EMF
EMNEG:  ghi     rd              ; E < 0
        adi     3
        shl
        lbdf    EMSCI           ; E < -3
        ldi     '.'
        str     ra
        inc     ra
        ghi     rd
        sdi     0
        smi     1               ; zeros = -E - 1
        plo     rd
EMZ1:   glo     rd
        lbz     EMF
        ldi     '0'
        str     ra
        inc     ra
        dec     rd
        lbr     EMZ1
EMSCI:  lda     rb              ; d[.ddd]E[+-]nn
        str     ra
        inc     ra
        dec     rc
        glo     rc
        lbz     EMS1
        ldi     '.'
        str     ra
        inc     ra
EMS0:   glo     rc
        lbz     EMS1
        lda     rb
        str     ra
        inc     ra
        dec     rc
        lbr     EMS0
EMS1:   ldi     'E'
        str     ra
        inc     ra
        ghi     rd
        shl
        lbdf    EMS2
        ldi     '+'
        str     ra
        inc     ra
        ghi     rd
        lbr     EMS3
EMS2:   ldi     '-'
        str     ra
        inc     ra
        ghi     rd
        sdi     0
EMS3:   plo     rc
        ldi     0
        plo     rd
EMS4:   glo     rc
        smi     10
        lbnf    EMS5
        plo     rc
        inc     rd
        lbr     EMS4
EMS5:   glo     rd
        adi     '0'
        str     ra
        inc     ra
        glo     rc
        adi     '0'
        str     ra
        inc     ra
EMEND:  ldi     0
        str     ra
        ldp     rf,OBUF
FOP1:   lda     rf
        lbz     FOPX
        call    PCH
        lbr     FOP1
FOPX:   rtn
