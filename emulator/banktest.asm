; ============================================================================
;  banktest.asm - mini-cookie GAL #2 memory map and bank register (OUT 5)
;  Runs from chip A (8000), so the OUT 5 code is never banked away.
;  Expects chip B = 32 KB (pages 0/1; B1/B2 not connected, so page n aliases n&1).
;  Entry 8000: run all checks, print results, stop.
; ============================================================================
        cpu     1802

WIN     equ     4000h           ; chip B window 4000-7FFF
WINTOP  equ     7FFFh
XSEL    equ     3800h           ; /XSEL window 3800-3FFF (GAL #2 14K map), nothing fitted: open bus
XSELTOP equ     3FFFh

        org     8000h
        lbr     START           ; entry point 8000
        include "testlib.inc"   ; CHK lives here, in chip A

START:  ldi     FAILS>>8
        phi     0Fh
        ldi     FAILS&0FFh
        plo     0Fh
        ldi     0
        str     0Fh
        call    PUTS
        db      "BANK TEST",13,10,0

        ldi     0
        call    SETB            ; page 0 (the reset state)
        ldi     WIN>>8
        phi     8
        ldi     WIN&0FFh
        plo     8               ; R8 = 4000
        ldi     WINTOP>>8
        phi     0Dh
        ldi     WINTOP&0FFh
        plo     0Dh             ; RD = 7FFF (R9 is the console's serial scratch)
        ldi     FIXV>>8
        phi     0Ah
        ldi     FIXV&0FFh
        plo     0Ah             ; RA = fixed variable in chip A
        ldi     0A5h
        str     0Ah

        ldi     11h             ; page 0 patterns
        str     8
        ldi     22h
        str     0Dh
        ldi     1
        call    SETB            ; page 1
        ldi     33h
        str     8
        ldi     44h
        str     0Dh
        ldn     8
        smi     33h
        call    CHK
        db      "page 1: 4000 holds what was written there",13,10,0
        ldn     0Dh
        smi     44h
        call    CHK
        db      "page 1: 7FFF holds what was written there",13,10,0
        ldn     0Ah
        smi     0A5h
        call    CHK
        db      "chip A variable unchanged with page 1 selected",13,10,0

        ldi     0
        call    SETB
        ldn     8
        smi     11h
        call    CHK
        db      "page 0: 4000 kept its value across the switch",13,10,0
        ldn     0Dh
        smi     22h
        call    CHK
        db      "page 0: 7FFF kept its value across the switch",13,10,0
        ldn     0Ah
        smi     0A5h
        call    CHK
        db      "chip A variable unchanged with page 0 selected",13,10,0

        ldi     2
        call    SETB            ; B1 set, not connected: aliases page 0
        ldn     8
        smi     11h
        call    CHK
        db      "bank 2 aliases page 0 (B1 not connected)",13,10,0
        ldi     3
        call    SETB            ; B1+B0: aliases page 1
        ldn     8
        smi     33h
        call    CHK
        db      "bank 3 aliases page 1",13,10,0
        ldi     7
        call    SETB
        ldn     0Dh
        smi     44h
        call    CHK
        db      "bank 7 aliases page 1 (7FFF)",13,10,0
        ldi     0FAh            ; only D2..D0 are latched: FA = bank 2
        call    SETB
        ldn     8
        smi     11h
        call    CHK
        db      "D3-D7 ignored: bank byte FA acts as 2",13,10,0

        ldi     0
        call    SETB
        ldi     XSEL>>8
        phi     0Bh
        ldi     XSEL&0FFh
        plo     0Bh
        ldn     0Bh
        smi     0FFh
        call    CHK
        db      "3800 reads FF (/XSEL, open bus)",13,10,0
        ldi     00h
        str     0Bh
        ldn     0Bh
        smi     0FFh
        call    CHK
        db      "3800 write ignored",13,10,0
        ldi     XSELTOP>>8
        phi     0Bh
        ldi     XSELTOP&0FFh
        plo     0Bh
        ldn     0Bh
        smi     0FFh
        call    CHK
        db      "3FFF reads FF (top of /XSEL)",13,10,0
        ldi     0
        phi     0Bh
        plo     0Bh             ; R11 = 0000 (ROM)
        ldn     0Bh
        plo     0Ch             ; RC.0 = ROM byte 0 (71h)
        ldi     0
        str     0Bh             ; try to overwrite it with 00
        glo     0Ch
        str     2               ; M(R2) = original byte (X = 2)
        ldn     0Bh
        sm                      ; D = original - now
        call    CHK
        db      "ROM write ignored",13,10,0

        call    PUTS
        db      "FAILS=",0
        ldi     FAILS>>8
        phi     0Fh
        ldi     FAILS&0FFh
        plo     0Fh
        ldn     0Fh
        call    PHEX2
        call    CRLF
        lbr     DONE

; SETB: D = bank value; latches D2..D0 into the bank register (OUT 5).
;  R2 (X) points at a free byte; OUT increments it, hence the DEC.
SETB:   str     2
        out     5
        dec     2
        rtn

FIXV:   db      0
FAILS:  db      0

        include "../basic/console.inc"
        end
