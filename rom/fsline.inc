; ============================================================================
;  fsline.inc - helpers on top of fs.inc for reading and writing text.  In the
;  boot ROM (table: ../osapi.inc).
;
;     FSGETLN  read a line.  RA.0 = channel, RF = buffer of 119 bytes,
;              RA.1 = 0 text (CR or LF ends, empty lines skipped: LOAD)
;                     1 data (LF ends, CR dropped, empty lines returned)
;              D = 0: RC.0 = length, buffer zero terminated.  D = E_EOF:
;              nothing left.  Else a file error.  TAB becomes a space, other
;              control characters are dropped, a line is cut at 118.
;     FSEOF    RA.0 = channel (open for reading).  D = 0 more to read,
;              E_EOF at the end, else a file error.
;     FSOUTC   write the character D to channel R9.0.  D = error.  Unlike
;              FSPUTC it keeps R8, RA-RD and RF.  Clobbers R9.
; ============================================================================
FSGETLN: ldptr  fb,LNS_CH
        glo     fa
        str     fb
        inc     fb
        ghi     fa
        str     fb              ; mode
        inc     fb
        ldi     0
        str     fb              ; length
        inc     fb
        str     fb              ; any
        stp     fz,LNS_PTR
GL1:    ldptr   fb,LNS_CH
        ldn     fb
        plo     fa
        call    FSGETC
        lbdf    GLEOF
        plo     fd
        ldptr   fb,LNS_ANY
        ldi     1
        str     fb
        glo     fd
        xri     10
        lbz     GLLF
        glo     fd
        xri     13
        lbz     GLCR
        glo     fd
        xri     9
        lbnz    GL2
        ldi     ' '
        plo     fd
GL2:    glo     fd
        smi     ' '
        lbnf    GL1
        ldptr   fb,LNS_LEN
        ldn     fb
        smi     118
        lbdf    GL1
        call    GLAT            ; R9 = buffer + length
        glo     fd
        str     f9
        ldptr   fb,LNS_LEN
        ldn     fb
        adi     1
        str     fb
        lbr     GL1
GLCR:   ldptr   fb,LNS_MODE
        ldn     fb
        lbnz    GL1             ; data: the LF ends the line
        lbr     GLEND
GLLF:   ldptr   fb,LNS_MODE
        ldn     fb
        lbnz    GLOK
GLEND:  ldptr   fb,LNS_LEN      ; text: skip empty lines
        ldn     fb
        lbz     GL1
        lbr     GLOK
GLEOF:  plo     fd              ; D = error
        xri     E_EOF
        lbnz    GLERR
        ldptr   fb,LNS_MODE     ; a last line without its LF still counts
        ldn     fb
        lbz     GLTX
        ldptr   fb,LNS_ANY
        ldn     fb
        lbnz    GLOK
        lbr     GLERR
GLTX:   ldptr   fb,LNS_LEN
        ldn     fb
        lbnz    GLOK
GLERR:  glo     fd
        rtn
GLOK:   call    GLAT
        ldi     0
        str     f9
        ldptr   fb,LNS_LEN
        ldn     fb
        plo     fc
        ldi     0
        rtn
GLAT:   ldm     f9,LNS_PTR
        ldptr   fb,LNS_LEN
        sex     fb
        glo     f9
        add
        plo     f9
        ghi     f9
        adci    0
        phi     f9
        sex     rSP
        rtn

FSEOF:  call    SELCH
        lbnz    FPX
        fcbp    fb,FB_FL
        ldn     fb
        ani     1
        lbz     PNO
        ldn     fb
        ani     2
        lbnz    PMODE
        fcbp    fa,FB_POS
        fcbp    fb,FB_SIZE
        call    CMP4
        smi     1
        lbnz    FE_END
        rtn                     ; D = 0
FE_END: ldi     E_EOF
        rtn

FSOUTC: phi     9               ; the character
        ghi     8
        stxd
        glo     8
        stxd
        ghi     10
        stxd
        glo     10
        stxd
        ghi     11
        stxd
        glo     11
        stxd
        ghi     12
        stxd
        glo     12
        stxd
        ghi     13
        stxd
        glo     13
        stxd
        ghi     15
        stxd
        glo     15
        stxd
        glo     9
        plo     10
        ghi     9
        call    FSPUTC
        plo     9               ; error code
        irx
        ldxa
        plo     15
        ldxa
        phi     15
        ldxa
        plo     13
        ldxa
        phi     13
        ldxa
        plo     12
        ldxa
        phi     12
        ldxa
        plo     11
        ldxa
        phi     11
        ldxa
        plo     10
        ldxa
        phi     10
        ldxa
        plo     8
        ldx
        phi     8
        glo     9
        rtn
