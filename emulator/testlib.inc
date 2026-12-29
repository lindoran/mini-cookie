;============================================================================
;  testlib.inc - shared by banktest.asm and sdtest.asm (mini-cookie board tests)
;  Assemble with asl, then p2bin / p2hex.  To run: reset with no bootable card,
;  press Enter, and send the .hex at the boot ROM's recovery prompt.  It loads at
;  8000 (chip A, never banked) and starts by itself.  The console routines are
;  the program's own copy (console.inc), so no ROM addresses are used.
; ============================================================================
        include "../basic/defs.inc"

PUTC    equ     CONOUT
PHEX2   equ     CONHEX2
PUTS    equ     CONPUTS
CRLF:   ldi     CR
        call    CONOUT
        ldi     LF
        lbr     CONOUT
DONE:   call    PUTS
        db      "DONE - RESET TO CONTINUE",13,10,0
STOP:   call    CONIN
        lbr     STOP

; ---- CHK: D = 0 passes.  Inline name follows the call:  call CHK / db "text",13,10,0
;  Prints "ok   " or "FAIL " first, then tail-jumps into PUTS, which prints the
;  inline name (R6 still points at it) and returns to our caller.  Counts FAILS.
CHK:    lbnz    CHKF
        call    PUTS
        db      "ok   ",0
        lbr     CHKN
CHKF:   ldi     FAILS>>8
        phi     0Fh
        ldi     FAILS&0FFh
        plo     0Fh
        ldn     0Fh
        adi     1
        str     0Fh
        call    PUTS
        db      "FAIL ",0
CHKN:   lbr     PUTS
