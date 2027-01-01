; test routines for CALL / USR; BLOADed to USERML.  One 8 byte slot per entry.
        cpu     1802
        include "../entry.inc"
        org     0F230h
        lbr     DOUBLE          ; +0
        org     0F238h
        lbr     SHOW            ; +8
        org     0F240h
        lbr     TRASH           ; +16
        org     0F248h
        lbr     LEAVE           ; +24

DOUBLE: glo     15              ; RF = 2 * RF
        shl
        plo     15
        ghi     15
        shlc
        phi     15
        sep     5

; print "ML " and RF in hex with the console entries; return RF unchanged
SHOW:   ghi     15
        stxd
        glo     15
        stxd
        sep     4
        dw      E_CONPUTS
        db      "ML ",0
        irx
        ldxa
        plo     15
        ldx
        phi     15
        dec     2
        dec     2               ; keep the copy on the stack
        ghi     15
        sep     4
        dw      E_CONHEX2
        irx
        ldxa
        plo     15
        ldx
        phi     15
        dec     2
        dec     2
        glo     15
        sep     4
        dw      E_CONHEX2
        ldi     0Dh
        sep     4
        dw      E_CONOUT
        ldi     0Ah
        sep     4
        dw      E_CONOUT
        irx
        ldxa
        plo     15
        ldx
        phi     15
        sep     5

; clobber everything a routine may
TRASH:  ldi     0A5h
        phi     7
        plo     7
        phi     0
        phi     1
        phi     8
        plo     8
        phi     9
        plo     9
        phi     10
        phi     11
        phi     12
        phi     13
        phi     15
        plo     15
        ldi     0F2h
        phi     10
        sex     10              ; X need not be restored
        sep     5

LEAVE:  lbr     E_WARM
