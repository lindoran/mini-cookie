;============================================================================
;  bootrom.asm - the mini-cookie boot ROM.  Loads BASIC.BIN from a FAT16 SD
;  card to 8000h and runs it.  If that fails it says why, and then either
;  ENTER tries again or an Intel HEX file (basic.hex) sent over the serial
;  line is loaded and run.
;
;    asl -L -cpu 1802 bootrom.asm
;    p2bin bootrom.p bootrom.bin -r '$0000-$37FF' -l 0xFF
;
;  Clock 4 MHz.  Serial: Q = TXD, /EF3 = RXD.  Press ENTER after reset (the
;  bit time is measured from it, about 600 to 9600 baud).  Send HEX with a
;  line delay of 20 ms or more.
;
;  BASIC is entered with P = 3, R4/R5 = SCRT and RE.0 = the bit time.  It uses the
;  console, SD, file and number routines here through the jump table at 0100 (../osapi.inc).
;  The ROM's stack is at STKTOP, its HEX line buffer is BASIC's IBUF, and the
;  SD workspace is BASIC's own, all above the loaded image.
;============================================================================
INIMAGE equ     1               ; we are the includer of the library sources
        include "../basic/defs.inc"
        include "../memlayout.inc"
        include "../osapi.inc"

HBUF    equ     IBUF            ; HEX line buffer (page aligned)
BUFMAX  equ     94
CTRLC   equ     03h

; register names
rBAUD   equ     14
rSER    equ     9
rLP     equ     11
rPTR    equ     7
rEND    equ     8
rCNT    equ     10
rTMP    equ     13
rACC    equ     15

        org     0000h
        dis                     ; interrupts off, X = P = 0
        db      00h
        lbr     INIT

; ---- OS interface: signature, version, jump table (../osapi.inc) ------------
osent   macro   at,target
        if      $<>at
        error   "OS jump table moved"
        endif
        lbr     target
        endm

        org     OSJT
        db      OSSIG1,OSSIG2,OSVER
        osent   OS_SCALL,SCRTCALL
        osent   OS_SRET,SCRTRET
        osent   OS_CONOUT,CONOUT
        osent   OS_CONIN,CONIN
        osent   OS_CONBRK,CONBRK
        osent   OS_CONCLR,CONCLR
        osent   OS_CONPUTS,CONPUTS
        osent   OS_CONHEX2,CONHEX2
        osent   OS_SYNC,SYNC
        osent   OS_SDINIT,SDINIT
        osent   OS_SDREAD,SDREAD
        osent   OS_SDWRITE,SDWRITE
        osent   OS_SDINC,SDINC
        osent   OS_FSMOUNT,FSMOUNT
        osent   OS_FSOPEN,FSOPEN
        osent   OS_FSGETC,FSGETC
        osent   OS_FSPUTC,FSPUTC
        osent   OS_FSREAD,FSREAD
        osent   OS_FSWRITE,FSWRITE
        osent   OS_FSCLOSE,FSCLOSE
        osent   OS_FSDELETE,FSDELETE
        osent   OS_FSDIRFIRST,FSDIRFIRST
        osent   OS_FSDIRNEXT,FSDIRNEXT
        osent   OS_FSNAME,FSNAME
        osent   OS_FADD,FADD
        osent   OS_FSUB,FSUB
        osent   OS_FMUL,FMUL
        osent   OS_FDIV,FDIV
        osent   OS_MOV5,MOV5
        osent   OS_F1LD,F1LD
        osent   OS_F2LD,F2LD
        osent   OS_F1ST,F1ST
        osent   OS_F1TO2,F1TO2
        osent   OS_FZERO1,FZERO1
        osent   OS_FNEG,FNEG
        osent   OS_ITOF,ITOF
        osent   OS_FTOU,FTOU
        osent   OS_FTOI,FTOI
        osent   OS_FCMP,FCMP
        osent   OS_FINT,FINT
        osent   OS_ATOF,ATOF
        osent   OS_FOUT,FOUT
        osent   OS_DIV10,DIV10
        osent   OS_FSGETLN,FSGETLN
        osent   OS_FSEOF,FSEOF
        osent   OS_FSOUTC,FSOUTC

        include "../basic/console.inc"  ; SCRT, CONOUT, SYNC, CONPUTS, CONHEX2

; ---- reset and autobaud (one page: short, cycle counted branches) ----------
        align   256
INIT:   ldi     INIT3>>8
        phi     rpc
        ldi     INIT3&0FFh
        plo     rpc
        sep     rpc
INIT3:  ldp     rsp,STKTOP
        sex     rsp
        ldp     rcall,SCRTCALL
        ldp     rret,SCRTRET
        seq                     ; TXD idle
AB:     ldi     0
        phi     rBAUD
        plo     rBAUD
ABW:    bn3     ABW             ; wait for start bit
ABL1:   inc     rBAUD           ; count start bit    (4 cycles per count)
        b3      ABL1
ABL2:   inc     rBAUD           ; count data bit 0 (a 1 for CR)
        bn3     ABL2
        ghi     rBAUD           ; two bit times counted: N = total / 2
        shr
        phi     rBAUD
        glo     rBAUD
        shrc
        plo     rBAUD
        ghi     rBAUD
        bnz     AB              ; N >= 256: too slow, try again
        glo     rBAUD
        smi     8
        bnf     AB              ; N < 8: too fast, try again
        call    SYNC            ; let the rest of the CR go by
        call    CONPUTS
        db      CR,LF,"MINI-COOKIE BOOT",CR,LF,0
        lbr     BOOT
        if      (ABL2>>8)<>(AB>>8)
        error   "autobaud crosses a page"
        endif

; ---- HEX line reader (own page) ---------------------------------------------
        align   256
; ---- GETLN: silent line reader for the HEX loader --------------------------
;  Same bit timing as GETC, but the stop-bit slack (1.5 bit times) is spent
;  storing the character and going straight back to the start-bit wait, so
;  back-to-back characters at full line rate are received.  No echo, control
;  characters other than CR are dropped, CR ends the line.  Leaves rLP = HBUF.
GETLN:  ldi     HBUF>>8
        phi     rLP
        ldi     HBUF&0FFh
        plo     rLP
LW:     bn3     LW
        glo     rBAUD
        shr
        smi     1
LH:     smi     1
        bnz     LH
        b3      LS
        br      LW
LS:     ldi     8
        phi     rSER
        glo     rBAUD
        smi     2
LD:     smi     1
        bnz     LD
LB:     bn3     LM
        glo     rSER
        shr
        plo     rSER
        br      LJ
LM:     glo     rSER
        shr
        ori     80h
        plo     rSER
LJ:     ghi     rSER
        smi     1
        phi     rSER
        bz      LX
        glo     rBAUD
        smi     6
LL:     smi     1
        bnz     LL
        br      LB
LX:     glo     rSER
        xri     CR
        bz      LEOL
        glo     rSER
        smi     20h
        bnf     LCTL            ; control character
        glo     rLP
        smi     BUFMAX
        bdf     LW              ; line full: ignore
        glo     rSER
        str     rLP
        inc     rLP
        br      LW
LCTL:   glo     rSER            ; control character: ESC / ^C abort, rest ignored
        xri     ESC
        bz      LESC
        glo     rSER
        xri     CTRLC
        bz      LESC
        br      LW
LESC:   ldi     HBUF&0FFh        ; line = ESC marker, then end the line
        plo     rLP
        ldi     ESC
        str     rLP
        inc     rLP
LEOL:   ldi     0
        str     rLP
        ldi     HBUF&0FFh
        plo     rLP
        rtn


; ---- boot -----------------------------------------------------------------
BOOT:   ldp     rsp,STKTOP
        sex     rsp
        ldp     r8,SDTYPE       ; new or re-seated card: initialise again
        ldi     0
        str     r8
        lbr     FBOOT           ; runs the file, or comes back at BOOTERR

; D = error code from FBOOT or the SD driver
BOOTERR:
        plo     r7
        ldp     rsp,STKTOP
        sex     rsp
        glo     r7
        xri     01h
        lbz     M_01
        glo     r7
        xri     0E1h
        lbz     M_E1
        glo     r7
        xri     0E2h
        lbz     M_E2
        glo     r7
        xri     0E3h
        lbz     M_E3
        glo     r7
        xri     0E4h
        lbz     M_E4
        glo     r7
        xri     0E5h
        lbz     M_E5
        call    CONPUTS
        db      "SD CARD ERROR ",0
        glo     r7
        call    CONHEX2
        call    CONPUTS
        db      CR,LF,0
        lbr     RECOVER
M_01:   call    CONPUTS
        db      "NO SD CARD",CR,LF,0
        lbr     RECOVER
M_E1:   call    CONPUTS
        db      "CARD IS NOT FORMATTED",CR,LF,0
        lbr     RECOVER
M_E2:   call    CONPUTS
        db      "CARD IS NOT FAT16",CR,LF,0
        lbr     RECOVER
M_E3:   call    CONPUTS
        db      "BASIC.BIN NOT FOUND",CR,LF,0
        lbr     RECOVER
M_E4:   call    CONPUTS
        db      "BASIC.BIN IS EMPTY OR TOO BIG",CR,LF,0
        lbr     RECOVER
M_E5:   call    CONPUTS
        db      "BASIC.BIN IS DAMAGED",CR,LF,0

; ---- recovery: ENTER retries, ':' records are loaded and run at BASORG ------
RECOVER:
        call    CONPUTS
        db      "ENTER = TRY AGAIN, OR SEND BASIC.HEX",CR,LF,0
        ldi     0
        phi     rTMP            ; RD.1 = error count
        phi     rCNT
        plo     rCNT            ; RA = bytes loaded
LL1:    call    GETLN           ; silent, full line rate
        ldn     rLP
        lbnz    LL2
        ghi     rTMP            ; blank line: retry, unless a load is under way
        lbnz    LL1
        ghi     rCNT
        lbnz    LL1
        glo     rCNT
        lbnz    LL1
        call    SYNC
        lbr     BOOT
LL2:    xri     ESC
        lbz     RECOVER
        ldn     rLP
        xri     ":"
        lbnz    LBAD
        inc     rLP
        ldi     0
        plo     rEND            ; checksum = 0
        call    HEXB
        lbdf    LBAD
        plo     rTMP            ; RD.0 = byte count
        call    HEXB
        lbdf    LBAD
        phi     rPTR
        call    HEXB
        lbdf    LBAD
        plo     rPTR
        call    HEXB
        lbdf    LBAD
        phi     rEND            ; R8.1 = record type
LD1:    glo     rTMP
        lbz     LCK
        call    HEXB
        lbdf    LBAD
        ghi     rEND
        lbnz    LNEXT           ; not a data record
        glo     rACC
        str     rPTR
        glo     rACC
        str     rsp
        ldn     rPTR
        xor
        lbz     LOK
        ghi     rTMP            ; read-back failed (ROM / open bus)
        adi     1
        phi     rTMP
LOK:    inc     rPTR
        inc     rCNT
LNEXT:  dec     rTMP
        lbr     LD1
LCK:    call    HEXB            ; checksum byte
        lbdf    LBAD
        glo     rEND
        lbnz    LBAD
        ghi     rEND
        xri     1
        lbnz    LL1             ; not the end record
        ghi     rTMP
        lbnz    LERR
        ghi     rCNT
        lbnz    LRUN
        glo     rCNT
        lbz     RECOVER         ; nothing was loaded
LRUN:   call    SYNC
        lbr     BASORG
LBAD:   ghi     rTMP
        adi     1
        lbdf    LL1             ; stays at FF
        phi     rTMP
        lbr     LL1
LERR:   call    CONPUTS
        db      "HEX ERRORS: ",0
        ghi     rTMP
        call    CONHEX2
        call    CONPUTS
        db      CR,LF,0
        lbr     RECOVER

; ---- CVT: D = ASCII char -> D = nibble 0-F, or FF if not a hex digit --------
CVT:    str     rSP             ; keep the character
        smi     61h
        lbnf    CV0             ; below 'a'
        smi     6
        lbdf    CVBAD           ; above 'f'
        adi     16              ; 'a'..'f' -> 10..15
        rtn
CV0:    ldx
        smi     30h
        lbnf    CVBAD
        smi     0Ah
        lbnf    CVDIG
        smi     7
        lbnf    CVBAD
        smi     6
        lbdf    CVBAD
        adi     16
        rtn
CVDIG:  adi     0Ah
        rtn
CVBAD:  ldi     0FFh
        rtn

; ---- HEXB: two hex digits at rLP -> D (and RF.0); adds to checksum R8.0 -----
;  returns DF = 1 on error (end of line or non-hex character)
HEXB:   ldn     rLP
        lbz     HBE
        lda     rLP
        call    CVT
        plo     rACC
        xri     0FFh
        lbz     HBE
        ldn     rLP
        lbz     HBE
        lda     rLP
        call    CVT
        str     rSP
        xri     0FFh
        lbz     HBE
        glo     rACC
        shl
        shl
        shl
        shl
        add                     ; high nibble * 16 + low nibble
        plo     rACC
        str     rSP
        glo     rEND
        add
        plo     rEND            ; checksum += byte
        glo     rACC
        adi     0               ; D = byte, DF = 0
        rtn
HBE:    ldi     0FFh
        adi     1               ; D = 0, DF = 1
        rtn


        include "sdrom.inc"
        include "fs.inc"
        include "fsline.inc"
        include "fpmath.inc"
        include "numlib.inc"
        include "fat16.inc"

        if      $>3800h
        error   "boot ROM does not fit below 3800h"
        endif
        end
