; ============================================================================
;  MON8K - simple CDP1802 ROM monitor for the mini-cookie (14K ROM, 48K RAM)
;
;  Memory map : ROM 0000-37FF (14K EEPROM), 3800-3FFF /XSEL window (nothing
;               fitted, open bus), RAM 4000-FFFF (chip B window 4000-7FFF,
;               chip A 8000-FFFF).  See MEMORY-MAP.md.  This monitor itself is
;               under 6K and uses 0000-164F; the rest of the ROM is free for
;               BASIC (pad with FF, which is what an erased EEPROM reads).
;               The monitor still only needs RAM 4000-BFFF.
;  Clock      : 4 MHz (all serial timing is derived from this by autobaud)
;  Serial     : bit-banged, Q = TXD, /EF3 = RXD, identical to the MemberCHIP
;               card (Q high = idle/mark, EF3 = 1 while the line is space)
;  Assembler  : Macroassembler AS (asl), tested with V1.42 Beta [Bld 306]:
;                 asl -L -cpu 1802 mon8k.asm
;                 p2bin mon8k.p mon8k.bin -r 0x0000-0x37FF -l 0xFF
;               (the image is 14336 bytes; program it into a 16K or larger
;               EEPROM at 0000, see MEMORY-MAP.md section 1.1)
;
;  First thing after reset: press ENTER once.  The monitor times the start
;  bit and the first data bit of that CR (2 bit times) to find the baud rate.
;  Works from about 600 to 9600 baud at 4 MHz (TX/RX loops need N >= 8).
;
;  Commands (upper or lower case, hex numbers without prefix):
;     D [start [end]]   dump; no args = continue, default length 80h
;     E [addr]          examine/deposit: shows "AAAA: XX ", type a hex value
;                       and ENTER to deposit, ENTER alone to skip, . to quit
;     M [addr] b b ..   deposit bytes (verified by read-back)
;     G [addr]          run code at addr (see below)
;     L                 load Intel HEX (type 00/01; 03/05 ignored)
;     S                 initialise the SD card (sdrom.inc)
;     R [lba [addr]]    read one SD block to addr
;     W [lba [addr]]    write one SD block from addr (overwrites the card)
;     B [lba]           boot a wedge from SD (header at lba, default 1)
;     ? or H            help
;     ESC (or ^C)       abort: at the prompt, in E, and during L it prints BREAK
;                       and returns to the prompt; during D any key stops the
;                       dump (checked once per line, see PUTC)
;
;  Register use (monitor):
;     R2 = stack (X)      R3 = program counter   R4 = SCRT call  R5 = SCRT return
;     R6 = SCRT link      R7 = "current address" (kept between commands)
;     R9 = serial scratch RE.0 = bit-time constant N (4N machine cycles/bit)
;     R1 = RX activity counter: PUTC samples /EF3 on every bit slot and counts
;          the samples that saw space (a host character in progress).  D clears
;          it and tests it after every line.  User code may use R1 freely.
;     RE.1 = SCRT scratch.  R8,RA-RD,RF = scratch.
;
;  Running your own code (G):
;     Entered with P=3, X=2, R4/R5 = SCRT call/return, stack valid, R6 = WARM.
;     Return to the monitor with SEP R5 (or LBR WARM).  Keep RE.0 intact.
;     Monitor services, called the SCRT way:  SEP R4 / DW vector
;        0010h PUTC   D = character to send            (clobbers R9)
;        0013h GETC   returns D = character (waits)    (clobbers R9)
;        0016h PHEX2  D = byte, sends two hex digits   (clobbers RF.0, R9)
;        0019h PUTS   zero-terminated string follows the DW inline
;        001Ch CRLF
;        001Fh WARM   jump (not a call) back to the monitor prompt
;        0022h SDINIT / 0025h SDREAD / 0028h SDWRITE / 002Bh SDINC  (sdrom.inc:
;              SD card services; block number in SDLBA at BD00, buffer in RF)
;
;  Intel HEX upload: the loader does not echo and takes characters at full
;  line rate, but it cannot receive while it parses a line (about 14 ms per
;  16-byte record).  Give the terminal program a LINE delay of 20 ms or more;
;  no character delay is needed.  Typed or pasted commands are echoed, and
;  echoing takes a whole character time, so pasted commands need a character
;  delay of about 3 ms (4800) / 2 ms (9600) and a line delay of 20 ms.
; ============================================================================

        cpu     1802

STACKTOP equ    0BFFFh          ; stack grows down from here
BUF     equ     0BE00h          ; line buffer (page aligned: RB.0 = length)
BUFMAX  equ     94              ; max characters in a line
CR      equ     0Dh
LF      equ     0Ah
SPC     equ     20h
DOT     equ     2Eh

; ---- register names (plain numbers so it works with any asl version) -------
rSP     equ     2
rPC     equ     3
rCALL   equ     4
rRET    equ     5
rLNK    equ     6
rPTR    equ     7               ; current address, persists between commands
rEND    equ     8               ; end address / load checksum+type
rSER    equ     9               ; serial scratch
rCNT    equ     10
rLP     equ     11              ; line pointer
rVAL    equ     12              ; parsed hex value
rTMP    equ     13
rBAUD   equ     14              ; .0 = N, .1 = SCRT D-save
rACC    equ     15
rBRK    equ     1               ; RX activity counter (PUTC), cleared by D
ESC     equ     1Bh
CTRLC   equ     03h

; ---- macros ---------------------------------------------------------------
call    macro   target
        sep     rCALL
        db      (target>>8)&0FFh, target&0FFh
        endm

rtn     macro
        sep     rRET
        endm

setregs macro
        ldi     STACKTOP>>8
        phi     rSP
        ldi     STACKTOP&0FFh
        plo     rSP
        sex     rSP
        ldi     SCRTCALL>>8
        phi     rCALL
        ldi     SCRTCALL&0FFh
        plo     rCALL
        ldi     SCRTRET>>8
        phi     rRET
        ldi     SCRTRET&0FFh
        plo     rRET
        endm

; ============================================================================
;  Reset: DIS with X=P=0 reads its operand byte from the next location
;  (value 00 -> X=0,P=0), turns interrupts off and continues at 0002.
; ============================================================================
        org     0000h
        dis
        db      00h
        lbr     INIT

; ---- fixed service vectors --------------------------------------------------
        org     0010h
V_PUTC: lbr     PUTC
V_GETC: lbr     GETC
V_PHEX2: lbr    PHEX2
V_PUTS: lbr     PUTS
V_CRLF: lbr     CRLF
V_WARM: lbr     WARM
V_SDINIT: lbr   SDINIT          ; SD services: see sdrom.inc
V_SDREAD: lbr   SDREAD
V_SDWRITE: lbr  SDWRITE
V_SDINC: lbr    SDINC
V_FBOOT: lbr    FBOOT           ; FAT16 boot: see fat16.inc
V_FADD: lbr     FADD            ; floating point: see fpmath.inc
V_FSUB: lbr     FSUB
V_FMUL: lbr     FMUL
V_FDIV: lbr     FDIV

; ============================================================================
;  SCRT  (standard call and return).  R3 = PC, R4 = call, R5 = return,
;  R6 = link, R2 = stack.  Call: SEP R4 followed by a 2-byte address.
; ============================================================================
        org     0040h
EXITC:  sep     rPC
SCRTCALL:
        phi     rBAUD           ; save D
        sex     rSP
        glo     rLNK
        stxd
        ghi     rLNK
        stxd                    ; push old link
        ghi     rPC
        phi     rLNK
        glo     rPC
        plo     rLNK            ; link = return address (the DW)
        lda     rLNK
        phi     rPC
        lda     rLNK
        plo     rPC             ; PC = target, link = address after DW
        ghi     rBAUD           ; restore D
        br      EXITC

EXITR:  sep     rPC
SCRTRET:
        phi     rBAUD
        sex     rSP
        ghi     rLNK
        phi     rPC
        glo     rLNK
        plo     rPC             ; PC = return address
        inc     rSP
        ldxa
        phi     rLNK
        ldx
        plo     rLNK            ; pop old link
        ghi     rBAUD
        br      EXITR

; ============================================================================
;  Serial.  One bit = 4*N machine cycles, N = RE.0.  All loops below are
;  cycle-counted; do not change them without recounting.  Keep this block
;  inside one 256-byte page (short branches).
; ============================================================================
        org     0100h

; ---- SYNC: wait until the line has been idle for 12 bit times ---------------
SYNC:
SY0:    ldi     12
        phi     rSER
SY1:    b3      SY0             ; line went to space: start over
        glo     rBAUD
        smi     4
SY2:    smi     1
        bnz     SY2
        ghi     rSER
        smi     1
        phi     rSER
        bnz     SY1
        rtn

; ---- PUTC: send D --------------------------------------------------------
;  edge to edge = 4N cycles for start, each data bit and the stop bit
PUTC:   plo     rSER            ; R9.0 = character
        ldi     8
        phi     rSER            ; R9.1 = bit count
        req                     ; start bit
        b3      PQ1             ; RX poll (4 cycles either way): count a sample
        br      PQ1X            ; that sees space, so a key typed while we are
PQ1:    inc     rBRK            ; transmitting is noticed
PQ1X:   sex     rSP             ; (timing pad)
        glo     rBAUD
        smi     5
PT1:    smi     1
        bnz     PT1
PBIT:   glo     rSER
        shr                     ; DF = next data bit (LSB first)
        plo     rSER
        bdf     PONE
        req
        br      PJOIN
PONE:   seq
        sex     rSP             ; (timing pad)
PJOIN:  b3      PQ2             ; RX poll, once per data bit
        br      PQ2X
PQ2:    inc     rBRK
PQ2X:   glo     rBAUD
        smi     7
PT2:    smi     1
        bnz     PT2
        ghi     rSER
        smi     1
        phi     rSER
        bnz     PBIT
        sex     rSP             ; 4 pads = 8 cycles to line up the stop edge
        sex     rSP
        sex     rSP
        sex     rSP
        seq                     ; stop bit
        b3      PQ3             ; RX poll in the stop slot
        br      PQ3X
PQ3:    inc     rBRK
PQ3X:   glo     rBAUD
        smi     5
PT3:    smi     1
        bnz     PT3
        rtn

; ---- GETC: wait for a character, return it in D -----------------------------
GETC:
GW:     bn3     GW              ; wait for start bit (EF3 = 1)
        glo     rBAUD
        shr
        smi     1
GH:     smi     1
        bnz     GH              ; half bit
        b3      GS              ; still space?  then it is a real start bit
        br      GW
GS:     ldi     8
        phi     rSER
        glo     rBAUD
        smi     2
GD:     smi     1
        bnz     GD              ; to the middle of data bit 0
GB:     bn3     GM              ; sample: EF3 = 0 means mark = 1
        glo     rSER
        shr                     ; space = 0
        plo     rSER
        br      GJ
GM:     glo     rSER
        shr
        ori     80h             ; mark = 1
        plo     rSER
GJ:     ghi     rSER
        smi     1
        phi     rSER
        bz      GX              ; 8 bits done: return in mid last bit
        glo     rBAUD
        smi     6
GL:     smi     1
        bnz     GL
        br      GB
GX:     glo     rSER
        rtn

; ---- GETLN: silent line reader for the HEX loader --------------------------
;  Same bit timing as GETC, but the stop-bit slack (1.5 bit times) is spent
;  storing the character and going straight back to the start-bit wait, so
;  back-to-back characters at full line rate are received.  No echo, control
;  characters other than CR are dropped, CR ends the line.  Leaves rLP = BUF.
GETLN:  ldi     BUF>>8
        phi     rLP
        ldi     BUF&0FFh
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
LESC:   ldi     BUF&0FFh        ; line = ESC marker, then end the line
        plo     rLP
        ldi     ESC
        str     rLP
        inc     rLP
LEOL:   ldi     0
        str     rLP
        ldi     BUF&0FFh
        plo     rLP
        rtn

; ============================================================================
;  Reset entry: switch to P=3, set up SCRT, autobaud on the first CR.
;  Needs to be in one page as well (short-branch timing loops).
; ============================================================================
        org     0200h
INIT:   ldi     INIT3>>8
        phi     rPC
        ldi     INIT3&0FFh
        plo     rPC
        sep     rPC
INIT3:  setregs
        seq                     ; TXD idle (Q was cleared by reset)
        ldi     SDTYPE>>8       ; the card may have lost power: not initialised
        phi     rEND
        ldi     SDTYPE&0FFh
        plo     rEND
        ldi     0
        str     rEND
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
        call    PUTS
        db      CR,LF,"1802 MONITOR  ? = HELP",CR,LF,0
        lbr     MAIN

; ============================================================================
;  Everything from here on is not timing critical: long branches.
; ============================================================================
        org     0300h

; ---- CRLF / PUTS / PHEX2 ----------------------------------------------------
CRLF:   ldi     CR
        call    PUTC
        ldi     LF
        lbr     PUTC            ; tail call

; PUTS: string follows the call inline (R6 points at it), zero terminated
PUTS:   lda     rLNK
        lbz     PUTSX
        call    PUTC
        lbr     PUTS
PUTSX:  rtn

; PHEX2: D = byte -> two hex digits
PHEX2:  plo     rACC
        shr
        shr
        shr
        shr
        call    HEXCH
        glo     rACC
HEXCH:  ani     0Fh
        smi     0Ah
        lbdf    HC1
        adi     3Ah             ; (n-10)+3Ah = n+'0'
        lbr     PUTC
HC1:    adi     41h             ; (n-10)+'A'
        lbr     PUTC
; note: PHEX2 falls into HEXCH for the low digit, HEXCH tail-calls PUTC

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

; ---- SKIPSP: advance rLP past spaces ------------------------------------------
SKIPSP: ldn     rLP
        xri     SPC
        lbnz    SSX
        inc     rLP
        lbr     SKIPSP
SSX:    rtn

; ---- GETHEX: parse hex number at rLP into rVAL; D = digits found -------------
GETHEX: call    SKIPSP
        ldi     0
        phi     rVAL
        plo     rVAL
        plo     rTMP            ; digit count
GH1:    ldn     rLP
        call    CVT
        plo     rACC
        xri     0FFh
        lbz     GH9
        ldi     4
        phi     rTMP
GH2:    glo     rVAL
        shl
        plo     rVAL
        ghi     rVAL
        shlc
        phi     rVAL
        ghi     rTMP
        smi     1
        phi     rTMP
        lbnz    GH2
        glo     rACC
        str     rSP
        glo     rVAL
        or
        plo     rVAL
        inc     rLP
        inc     rTMP
        lbr     GH1
GH9:    glo     rTMP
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

; ---- GETLINE: read a line into BUF, uppercase, zero terminated ---------------
;  D = 0: echo (with backspace editing), D <> 0: silent.  ESC / ^C cancel:
;  the returned line is then the single character ESC.
;  Returns with rLP = BUF.
GETLINE: phi    rACC            ; RF.1 = no-echo flag
        ldi     BUF>>8
        phi     rLP
        ldi     BUF&0FFh
        plo     rLP
GL1:    call    GETC
        plo     rACC
        xri     CR
        lbz     GLCR
        glo     rACC
        xri     LF
        lbz     GL1
        glo     rACC
        xri     08h
        lbz     GLBS
        glo     rACC
        xri     7Fh
        lbz     GLBS
        glo     rACC
        xri     ESC
        lbz     GLCAN
        glo     rACC
        xri     CTRLC
        lbz     GLCAN
        glo     rACC
        smi     20h
        lbnf    GL1             ; control character: ignore
        glo     rACC
        smi     7Fh
        lbdf    GL1
        glo     rACC
        smi     61h             ; 'a'
        lbnf    GL2
        smi     1Ah
        lbdf    GL2             ; above 'z'
        glo     rACC
        smi     20h
        plo     rACC            ; to upper case
GL2:    glo     rLP
        smi     BUFMAX
        lbdf    GL1             ; line full: drop the character
        glo     rACC
        str     rLP
        inc     rLP
        ghi     rACC
        lbnz    GL1
        glo     rACC
        call    PUTC
        lbr     GL1
GLBS:   glo     rLP
        lbz     GL1
        dec     rLP
        ghi     rACC
        lbnz    GL1
        ldi     08h
        call    PUTC
        ldi     SPC
        call    PUTC
        ldi     08h
        call    PUTC
        lbr     GL1
GLCAN:  ldi     BUF&0FFh
        plo     rLP
        ldi     ESC
        str     rLP
        inc     rLP             ; line = single ESC (callers test for it)
GLCR:   ldi     0
        str     rLP
        ldi     BUF&0FFh
        plo     rLP
        ghi     rACC
        lbnz    GLRET
        call    CRLF
GLRET:  rtn

; ============================================================================
;  Command loop
; ============================================================================
MAIN:
WARM:   setregs
        call    PUTS
        db      "> ",0
        ldi     0
        call    GETLINE
        call    SKIPSP
        lda     rLP
        lbz     MAIN
        plo     rACC
        xri     ESC
        lbz     BREAK
        glo     rACC
        xri     "D"
        lbz     CMDD
        glo     rACC
        xri     "E"
        lbz     CMDE
        glo     rACC
        xri     "M"
        lbz     CMDM
        glo     rACC
        xri     "G"
        lbz     CMDG
        glo     rACC
        xri     "L"
        lbz     CMDL
        glo     rACC
        xri     "?"
        lbz     HELP
        glo     rACC
        xri     "H"
        lbz     HELP
        lbr     XCMD            ; S R W B (sdrom.inc), else falls back to BAD
BAD:    call    PUTS
        db      "?",CR,LF,0
        lbr     MAIN

; ---- BREAK: the one standard message for every ESC / ^C abort ------------------
BREAK:  call    PUTS
        db      "BREAK",CR,LF,0
        lbr     MAIN

HELP:   call    PUTS
        db      "D [s [e]]  dump",CR,LF
        db      "E [a]      examine/deposit (Enter=next  .=quit)",CR,LF
        db      "M [a] b..  deposit bytes",CR,LF
        db      "G [a]      go (return with SEP R5)",CR,LF
        db      "L          load Intel HEX",CR,LF
        db      "S          SD card init",CR,LF
        db      "R [l [a]]  SD read block l to a",CR,LF
        db      "W [l [a]]  SD write block l from a",CR,LF
        db      "B [l]      boot wedge from SD (default l=1)",CR,LF
        db      "ESC        abort E / L (any key stops D)",CR,LF,0
        lbr     MAIN

; ---- D: dump -------------------------------------------------------------------
CMDD:   call    SYNC            ; let the tail of the Enter key go by,
        ldi     0               ; then start counting RX activity from zero
        phi     rBRK
        plo     rBRK
        call    GETHEX
        lbz     D2              ; no start: continue from current address
        ghi     rVAL
        phi     rPTR
        glo     rVAL
        plo     rPTR
        call    GETHEX
        lbz     D2              ; no end: default length
        ghi     rVAL
        phi     rEND
        glo     rVAL
        plo     rEND
        lbr     DLOOP
D2:     glo     rPTR            ; end = start + 7Fh (clipped at FFFF)
        adi     7Fh
        plo     rEND
        ghi     rPTR
        adci    0
        phi     rEND
        lbnf    DLOOP
        ldi     0FFh
        phi     rEND
        plo     rEND
DLOOP:  glo     rPTR            ; stop when PTR > END
        str     rSP
        glo     rEND
        sm
        ghi     rPTR
        str     rSP
        ghi     rEND
        smb
        lbnf    DEND
        glo     rPTR            ; n = min(16, END-PTR+1)
        str     rSP
        glo     rEND
        sm
        plo     rTMP
        ghi     rPTR
        str     rSP
        ghi     rEND
        smb
        lbnz    DFULL
        glo     rTMP
        smi     0Fh
        lbdf    DFULL
        glo     rTMP
        adi     1
        plo     rTMP
        lbr     DHAVE
DFULL:  ldi     16
        plo     rTMP
DHAVE:  glo     rTMP
        plo     rLP             ; RB.0 = n for this line
        ghi     rPTR
        call    PHEX2
        glo     rPTR
        call    PHEX2
        call    PUTS
        db      ": ",0
        ghi     rPTR
        phi     rCNT
        glo     rPTR
        plo     rCNT
        ldi     16
        phi     rTMP            ; 16 hex slots, RD.0 = bytes left
DHX:    glo     rTMP
        lbz     DPAD
        lda     rCNT
        call    PHEX2
        ldi     SPC
        call    PUTC
        dec     rTMP
        lbr     DHN
DPAD:   call    PUTS
        db      "   ",0
DHN:    ghi     rTMP
        smi     1
        phi     rTMP
        lbnz    DHX
        ldi     SPC
        call    PUTC
        ghi     rPTR            ; ASCII column
        phi     rCNT
        glo     rPTR
        plo     rCNT
        glo     rLP
        plo     rTMP
DAS:    glo     rTMP
        lbz     DEOL
        lda     rCNT
        plo     rACC
        smi     20h
        lbnf    DDOT
        glo     rACC
        smi     7Fh
        lbdf    DDOT
        glo     rACC
        lbr     DPUT
DDOT:   ldi     DOT
DPUT:   call    PUTC
        dec     rTMP
        lbr     DAS
DEOL:   call    CRLF
        glo     rBRK            ; host sent something while we were printing?
        lbnz    DBRK
        ghi     rBRK
        lbnz    DBRK
        glo     rLP             ; PTR += n
        str     rSP
        glo     rPTR
        add
        plo     rPTR
        ghi     rPTR
        adci    0
        phi     rPTR
        lbdf    DEND            ; wrapped past FFFF
        lbr     DLOOP
DEND:   lbr     MAIN
DBRK:   call    SYNC            ; wait for the key's frame to finish
        lbr     BREAK

; ---- E: examine / deposit -------------------------------------------------------
CMDE:   call    GETHEX
        lbz     E1
        ghi     rVAL
        phi     rPTR
        glo     rVAL
        plo     rPTR
E1:     ghi     rPTR
        call    PHEX2
        glo     rPTR
        call    PHEX2
        call    PUTS
        db      ": ",0
        ldn     rPTR
        call    PHEX2
        ldi     SPC
        call    PUTC
        ldi     0
        call    GETLINE
        call    SKIPSP
        ldn     rLP
        xri     ESC
        lbz     BREAK
        ldn     rLP
        lbz     E2              ; empty: next address
        xri     "."
        lbz     E9
        call    GETHEX
        lbz     EBAD
        glo     rVAL
        str     rPTR
        glo     rVAL            ; verify by read-back (ROM / open bus fail)
        str     rSP
        ldn     rPTR
        xor
        lbnz    EBAD
E2:     inc     rPTR
        lbr     E1
E9:     lbr     MAIN
EBAD:   call    PUTS
        db      "?",CR,LF,0
        lbr     MAIN

; ---- M: deposit bytes -------------------------------------------------------------
CMDM:   call    GETHEX
        lbz     M1
        ghi     rVAL
        phi     rPTR
        glo     rVAL
        plo     rPTR
M1:     call    GETHEX
        lbz     M9
        glo     rVAL
        str     rPTR
        glo     rVAL
        str     rSP
        ldn     rPTR
        xor
        lbnz    EBAD
        inc     rPTR
        lbr     M1
M9:     ldn     rLP
        lbnz    EBAD            ; junk after the last number
        lbr     MAIN

; ---- G: go ------------------------------------------------------------------------
CMDG:   call    GETHEX
        lbz     G1
        ghi     rVAL
        phi     rPTR
        glo     rVAL
        plo     rPTR
G1:     sex     rSP
        ldi     0
        stxd
        stxd                    ; dummy frame so SEP R5 pops something
        ldi     WARM>>8
        phi     rLNK
        ldi     WARM&0FFh
        plo     rLNK            ; return address for SEP R5
        ldi     GOTAIL>>8
        phi     8
        ldi     GOTAIL&0FFh
        plo     8
        sep     8               ; run from R8 so R3 can be loaded
GOTAIL: ghi     rPTR
        phi     rPC
        glo     rPTR
        plo     rPC
        sep     rPC             ; P=3 at the user address

; ---- L: load Intel HEX ------------------------------------------------------------
CMDL:   call    PUTS
        db      "SEND HEX",CR,LF,0
        ldi     0
        phi     rTMP            ; RD.1 = error count
        phi     rCNT
        plo     rCNT            ; RA = bytes loaded
LL1:    call    GETLN           ; silent, full line rate
        ldn     rLP
        lbz     LL1             ; blank line
        xri     ESC
        lbz     BREAK
        ldn     rLP
        xri     ":"
        lbnz    LABORT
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
        lbnz    LNEXT           ; not a data record: skip the store
        glo     rACC
        str     rPTR
        glo     rACC
        str     rSP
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
        ghi     rEND            ; record type
        lbz     LL1
        smi     1
        lbz     LDONE
        ghi     rEND
        smi     3
        lbz     LL1
        ghi     rEND
        smi     5
        lbz     LL1
LBAD:   ghi     rTMP
        adi     1
        phi     rTMP
        lbr     LL1
LDONE:  ghi     rTMP
        lbnz    LERR
        call    PUTS
        db      "OK ",0
        ghi     rCNT
        call    PHEX2
        glo     rCNT
        call    PHEX2
        call    PUTS
        db      " BYTES",CR,LF,0
        lbr     MAIN
LERR:   call    PUTS
        db      "ERRORS: ",0
        ghi     rTMP
        call    PHEX2
        call    CRLF
        lbr     MAIN
LABORT: call    PUTS
        db      "ABORT",CR,LF,0
        lbr     MAIN

        include "sdrom.inc"
        include "fat16.inc"
        include "fpmath.inc"
        include "fs.inc"

        end
