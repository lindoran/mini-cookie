; ============================================================================
;  testlib.inc - shared by banktest.asm and sdtest.asm (mini-cookie, MON8K)
;  Programs are assembled with  asl -L -cpu 1802 x.asm  and p2bin, loaded at
;  8000 (chip A, never banked) and started with  G 8000  from the monitor.
; ============================================================================
        cpu     1802

PUTC    equ     0010h           ; MON8K service vectors, SCRT calls
PHEX2   equ     0016h
PUTS    equ     0019h
CRLF    equ     001Ch

rSP     equ     2
rCALL   equ     4
rRET    equ     5
rLNK    equ     6

call    macro   target
        sep     rCALL
        db      (target>>8)&0FFh, target&0FFh
        endm

rtn     macro
        sep     rRET
        endm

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
