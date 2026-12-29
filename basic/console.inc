; ============================================================================
;  console.inc - SCRT and the console.  All console I/O in BASIC goes through:
;     CONOUT   D = character to send                  (clobbers R9)
;     CONIN    returns D = character, waits           (clobbers R9)
;     CONBRK   D <> 0: a key arrived while sending since the last CONCLR /
;              CONBRK; the key is consumed            (clobbers RC, R1)
;     CONCLR   forget any such key                    (clobbers R1)
;  A display and keyboard driver replaces this file.
;
;  Bit-banged serial, Q = TXD, /EF3 = RXD.  RE.0 = bit-time constant N, measured
;  by the ROM before BASIC starts.  R1 counts RX activity seen while sending.
;  CONOUT and CONIN are cycle counted: do not
;  change them without recounting.  This block is one page (short branches).
; ============================================================================
        align   256
CONPAGE:

; ---- SCRT ------------------------------------------------------------------
K_EXITC:  sep     rpc
SCRTCALL:
        phi     re              ; save D
        sex     rsp
        glo     rlnk
        stxd
        ghi     rlnk
        stxd                    ; push old link
        ghi     rpc
        phi     rlnk
        glo     rpc
        plo     rlnk
        lda     rlnk
        phi     rpc
        lda     rlnk
        plo     rpc
        ghi     re
        br      K_EXITC

K_EXITR:  sep     rpc
SCRTRET:
        phi     re
        sex     rsp
        ghi     rlnk
        phi     rpc
        glo     rlnk
        plo     rpc
        inc     rsp
        ldxa
        phi     rlnk
        ldx
        plo     rlnk
        ghi     re
        br      K_EXITR

; ---- CONOUT ----------------------------------------------------------------
CONOUT: plo     r9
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
        rtn

; ---- CONIN -----------------------------------------------------------------
CONIN:
K_GW:     bn3     K_GW              ; wait for the start bit
        glo     re
        shr
        smi     1
K_GH:     smi     1
        bnz     K_GH
        b3      K_GS
        br      K_GW
K_GS:     ldi     8
        phi     r9
        glo     re
        smi     2
K_GD:     smi     1
        bnz     K_GD
K_GB:     bn3     K_GM
        glo     r9
        shr
        plo     r9
        br      K_GJ
K_GM:     glo     r9
        shr
        ori     80h
        plo     r9
K_GJ:     ghi     r9
        smi     1
        phi     r9
        bz      K_GX
        glo     re
        smi     6
K_GL:     smi     1
        bnz     K_GL
        br      K_GB
K_GX:     glo     r9
        rtn

        if      ($-1)>>8 <> CONPAGE>>8
        error   "console page overflowed"
        endif

; ---- break check -------------------------------------------------------------
CONBRK: ghi     r1
        lbnz    K_CB1
        glo     r1
        lbnz    K_CB1
        rtn                     ; D = 0: nothing
K_CB1:    call    SYNC            ; let the key's frame finish
        call    CONCLR
        ldi     1
        rtn
CONCLR: ldi     0
        phi     r1
        plo     r1
        rtn
; SYNC: wait ~30 bit times so the host's character frame has finished
SYNC:   ldi     24
        plo     rc
SY1:    glo     re
SY2:    smi     1
        lbnz    SY2
        dec     rc
        glo     rc
        lbnz    SY1
        rtn

; ---- helpers, all output through CONOUT --------------------------------------
; CONPUTS: zero terminated string follows the call inline
CONPUTS: lda    rlnk
        lbz     CPSX
        call    CONOUT
        lbr     CONPUTS
CPSX:   rtn
; CONHEX2: D = byte, sends two hex digits (clobbers RF.0, R9)
CONHEX2: plo    rf
        shr
        shr
        shr
        shr
        call    CONHC
        glo     rf
CONHC:  ani     0Fh
        smi     0Ah
        lbdf    CHC1
        adi     3Ah
        lbr     CONOUT
CHC1:   adi     41h
        lbr     CONOUT
