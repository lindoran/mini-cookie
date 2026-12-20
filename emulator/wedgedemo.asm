; ============================================================================
;  wedgedemo.asm - smallest useful wedge: proves the boot path and the ROM's
;  SD services.  Not a DOS; it prints a banner, reads block 5 with SDREAD (the
;  wedge carries no SD driver of its own), prints the result and returns.
;
;    asl -L -cpu 1802 wedgedemo.asm
;    p2bin wedgedemo.p wedgedemo.bin -l 0x00
;    python3 ../scripts/mkwedge.py wedgedemo.bin --load 8000 -o wedgedemo.wedge
;
;  Load address 8000 (chip A, never banked).  Entered by B (or G) with P=3,
;  X=2, R4/R5 = SCRT call/return; SEP R5 returns to the monitor.
; ============================================================================
        cpu     1802

PUTC    equ     0010h
PHEX2   equ     0016h
PUTS    equ     0019h
CRLF    equ     001Ch
SDINIT  equ     0022h
SDREAD  equ     0025h
SDWRITE equ     0028h
SDINC   equ     002Bh
SDLBA   equ     0BD00h          ; block number, 4 bytes big endian
CR      equ     0Dh
LF      equ     0Ah

call    macro   target
        sep     4
        db      (target>>8)&0FFh, target&0FFh
        endm

        org     8000h
        call    PUTS
        db      "WEDGE UP",CR,LF,0
        ldi     SDLBA>>8        ; SDLBA = 00000005
        phi     7
        ldi     SDLBA&0FFh
        plo     7
        ldi     0
        str     7
        inc     7
        str     7
        inc     7
        str     7
        inc     7
        ldi     5
        str     7
        ldi     82h             ; RF = 8200
        phi     0Fh
        ldi     0
        plo     0Fh
        call    SDREAD
        plo     8               ; keep the result code
        call    PUTS
        db      "SDREAD ",0
        glo     8
        call    PHEX2
        ldi     82h
        phi     7
        ldi     0
        plo     7
        call    PUTS
        db      " DATA ",0
        lda     7
        call    PHEX2
        ldn     7
        call    PHEX2
        call    CRLF
        sep     5               ; back to the monitor
        end
