; ============================================================================
;  sdrom.inc - SD card driver (mini-cookie)
;
;  In the boot ROM (table: ../osapi.inc).  Hardware: ../doc/sd-interface.md (OUT 7
;  drives CS / SCK / MOSI one edge per OUT, MISO comes back on EF1, SPI mode 0).
;  The bit tables are part of the code, so the driver needs no RAM tables.
;
;  Routines (SCRT calls):
;     SDINIT   initialise the card.                     D = 0 ok, else error
;     SDREAD   read block SDLBA to M(RF), RF += 512.     D = 0 ok, else error
;     SDWRITE  write 512 bytes at M(RF) to block SDLBA.  D = 0 ok, else error
;     SDINC    SDLBA = SDLBA + 1
;  SDLBA (4 bytes, big endian) is the block number as the host sees it.  For an
;  SDSC card the driver multiplies it by 512; the caller never has to know.
;  SDREAD / SDWRITE run SDINIT first if the card is not initialised yet.
;
;  Clobbered: R8, R9, RA, RB, RC, RD, D, DF, and RF (advanced by 512).
;  Preserved: R2 (stack, uses under 16 bytes), R4-R6, R7, RE.0, R1, SDLBA.
;
;  Error codes (D):
;     00 ok                     01 no card / CMD0 not answered
;     02 CMD8 answer unusable   03 ACMD41: card never became ready
;     04 CMD58 failed           06 CMD16 failed (SDSC only)
;     11 CMD17 rejected         12 no data token (timeout)    13 error token
;     21 CMD24 rejected         22 write data not accepted    23 busy too long
;
;  Workspace (RAM, fixed chip A / below the line buffer): see SDW below.
;  Registers inside the driver: R8 = OUT table pointer (and X during OUT),
;  R9.0 shift out, RA.0 shift in, RA.1 poll counter, RB.0 bit count,
;  RB.1 byte counter, RC pointer / 16 bit counter, RD.0 R1 / scratch, RF buffer.
; ============================================================================

sTAB    equ     8
sSH     equ     9
sIN     equ     10
sBC     equ     11
sWP     equ     12
sRS     equ     13
sBF     equ     15

ldptr   macro   reg,addr
        ldi     (addr)>>8
        phi     reg
        ldi     (addr)&0FFh
        plo     reg
        endm

; ---- RAM workspace (SDW is page aligned; SDBUF is the boot scratch sector) ---

; ============================================================================
;  First page: bit tables and the byte-level primitives (short branches)
; ============================================================================
        align   256
SDTAB:  db      01h,03h         ; +0  CS on, MOSI 0: SCK low, SCK high
        db      05h,07h         ; +2  CS on, MOSI 1
        db      04h,06h         ; +4  CS off, MOSI 1: idle clock
        db      04h             ; +6  CS off, SCK low

; SDBYTE: D = byte out, returns D = byte in.  CS stays asserted.
SDBYTE: plo     sSH
        ldi     0
        plo     sIN
        ldi     8
        plo     sBC
        ldi     SDTAB>>8
        phi     sTAB
SDB1:   glo     sSH
        shl
        plo     sSH             ; DF = next bit, MSB first
        ldi     0
        shlc
        shl                     ; D = bit * 2 = offset of the table pair
        adi     SDTAB&0FFh
        plo     sTAB
        sex     sTAB
        out     7               ; SCK low, MOSI = bit
        out     7               ; SCK high: card samples MOSI, MISO now valid
        sex     rSP
        glo     sIN
        shl
        plo     sIN
        b1      SDB2            ; EF1 branches when MISO = 1
        br      SDB3
SDB2:   glo     sIN
        ori     01h
        plo     sIN
SDB3:   dec     sBC
        glo     sBC
        bnz     SDB1
        glo     sIN
        rtn

; SDCLK: D = clocks with CS off and MOSI high.  Leaves the port at 04.
SDCLK:  plo     sBC
        ldi     SDTAB>>8
        phi     sTAB
SDK1:   ldi     (SDTAB&0FFh)+4
        plo     sTAB
        sex     sTAB
        out     7               ; 04
        out     7               ; 06: one clock
        sex     rSP
        dec     sBC
        glo     sBC
        bnz     SDK1
        ldi     (SDTAB&0FFh)+6
        plo     sTAB
        sex     sTAB
        out     7               ; 04
        sex     rSP
        rtn

; SDDESEL: CS off, then 8 idle clocks so the card releases DO.
SDDESEL: ldi    8
        lbr     SDCLK

        if      (SDDESEL>>8)<>(SDTAB>>8)
        error   "SD table page overflowed"
        endif

; ============================================================================
;  Second page: the 256 byte data loops, unrolled (short branches, one page)
; ============================================================================
        align   256
SDRTB:  db      05h,07h,05h,07h,05h,07h,05h,07h     ; MOSI held high:
        db      05h,07h,05h,07h,05h,07h,05h,07h     ; 8 x (SCK low, SCK high)

bitm    macro                   ; one received bit: OUT, OUT, SHL, OR in MISO
        out     7
        out     7
        shl
        bn1     $+4
        ori     01h
        endm

; SDF256: read 256 bytes to M(RF)++.  R8 walks the 16 OUTs of one byte.
SDF256: ldi     SDRTB>>8
        phi     sTAB
        ldi     0
        phi     sBC             ; 256 passes
        sex     sTAB
SDF1:   ldi     SDRTB&0FFh
        plo     sTAB
        ldi     0
        bitm
        bitm
        bitm
        bitm
        bitm
        bitm
        bitm
        bitm
        str     sBF
        inc     sBF
        ghi     sBC
        smi     1
        phi     sBC
        bnz     SDF1
        sex     rSP
        rtn

wbit    macro                   ; one transmitted bit, from R9.0 (MSB first)
        glo     sSH
        shl
        plo     sSH
        ldi     0
        shlc
        shl
        adi     SDTAB&0FFh
        plo     sTAB
        out     7
        out     7
        endm

; SDW256: write 256 bytes from M(RF)++ (data phase of CMD24)
SDW256: ldi     SDTAB>>8
        phi     sTAB
        ldi     0
        phi     sBC
        sex     sTAB
SDWL:   lda     sBF
        plo     sSH
        wbit
        wbit
        wbit
        wbit
        wbit
        wbit
        wbit
        wbit
        ghi     sBC
        smi     1
        phi     sBC
        bnz     SDWL
        sex     rSP
        rtn

        if      (SDW256>>8)<>(SDRTB>>8)
        error   "SD loop page overflowed"
        endif

; ============================================================================
;  Not timing critical from here on: long branches.
; ============================================================================

A_ZERO: db      00h,00h,00h,00h
A_VOLT: db      00h,00h,01h,0AAh        ; CMD8: 2.7-3.6 V, check pattern AA
A_HCS:  db      40h,00h,00h,00h         ; ACMD41: host supports SDHC
A_512:  db      00h,00h,02h,00h         ; CMD16: block length

; SDCMD: D = command number, R(sWP) -> 4 argument bytes (big endian).
;  Sends the 6 byte command, returns D = R1 (FF = no answer in 16 bytes),
;  also stored at SDR1.  CS is left asserted for any trailing bytes.
SDCMD:  ori     40h
        plo     sRS
        call    SDBYTE          ; D (command) survives the call
        ldi     4
        phi     sRS
SDC1:   lda     sWP
        call    SDBYTE
        ghi     sRS
        smi     1
        phi     sRS
        lbnz    SDC1
        glo     sRS             ; CRC byte: only CMD0 and CMD8 are checked
        xri     40h
        lbnz    SDC2
        ldi     95h
        lbr     SDC4
SDC2:   glo     sRS
        xri     48h
        lbnz    SDC3
        ldi     87h
        lbr     SDC4
SDC3:   ldi     01h
SDC4:   call    SDBYTE
        ldi     16
        phi     sIN             ; poll counter
SDC5:   ldi     0FFh
        call    SDBYTE
        plo     sRS
        ani     80h
        lbz     SDC6            ; top bit 0 = R1
        ghi     sIN
        smi     1
        phi     sIN
        lbnz    SDC5
SDC6:   ldptr   sWP,SDR1
        glo     sRS
        str     sWP
        rtn

; SDRN: D = count, reads that many bytes to M(R(sWP))++ (clocking FF)
SDRN:   phi     sBC
SDN1:   ldi     0FFh
        call    SDBYTE
        str     sWP
        inc     sWP
        ghi     sBC
        smi     1
        phi     sBC
        lbnz    SDN1
        rtn

; SDINC: SDLBA = SDLBA + 1
SDINC:  ldptr   sWP,SDLBA+3
        ldn     sWP
        adi     1
        str     sWP
        lbnf    SDIX
        dec     sWP
        ldn     sWP
        adci    0
        str     sWP
        lbnf    SDIX
        dec     sWP
        ldn     sWP
        adci    0
        str     sWP
        lbnf    SDIX
        dec     sWP
        ldn     sWP
        adci    0
        str     sWP
SDIX:   rtn

; SDARGB: SDARG = SDLBA (SDHC) or SDLBA * 512 (SDSC, byte addressing)
SDARGB: ldptr   sWP,SDTYPE
        ldn     sWP
        smi     2
        lbz     SDAH
        ldptr   sWP,SDLBA+3     ; SDSC: SDARG = (L2 L1 L0 00) shifted left once
        ldptr   sTAB,SDARG+2
        ldn     sWP
        shl
        str     sTAB
        dec     sWP
        dec     sTAB
        ldn     sWP
        shlc
        str     sTAB
        dec     sWP
        dec     sTAB
        ldn     sWP
        shlc
        str     sTAB
        ldptr   sTAB,SDARG+3
        ldi     0
        str     sTAB
        rtn
SDAH:   ldptr   sWP,SDLBA       ; SDHC: copy
        ldptr   sTAB,SDARG
        ldi     4
        phi     sBC
SDA1:   lda     sWP
        str     sTAB
        inc     sTAB
        ghi     sBC
        smi     1
        phi     sBC
        lbnz    SDA1
        rtn

; ---- SDINIT: 80 clocks, CMD0, CMD8, ACMD41 until ready, CMD58, CMD16 ----------
SDINIT: ldptr   sWP,SDTYPE
        ldi     0
        str     sWP             ; not initialised until proven otherwise
        ldi     80
        call    SDCLK
        ldi     3
        phi     sBC             ; three tries at CMD0
SI0:    ldptr   sWP,A_ZERO
        ldi     0
        call    SDCMD
        xri     01h
        lbz     SI1
        call    SDDESEL
        ghi     sBC
        smi     1
        phi     sBC
        lbnz    SI0
        ldi     01h
        rtn
SI1:    call    SDDESEL
        ldptr   sWP,A_VOLT
        ldi     8
        call    SDCMD
        xri     01h
        lbz     SI2
        ldptr   sWP,SDR1
        ldn     sWP
        ani     04h             ; illegal command: a v1 card
        lbnz    SI3
        call    SDDESEL
        ldi     02h
        rtn
SI2:    ldptr   sWP,SDOCR       ; v2 card: 4 byte echo follows R1
        ldi     4
        call    SDRN
        call    SDDESEL
        ldptr   sWP,SDOCR+2
        lda     sWP
        xri     01h
        lbnz    SIE2
        ldn     sWP
        xri     0AAh
        lbnz    SIE2
        ldi     1
        lbr     SIF
SIE2:   ldi     02h
        rtn
SI3:    call    SDDESEL
        ldi     0
SIF:    plo     sRS
        ldptr   sWP,SDHCS
        glo     sRS
        str     sWP             ; 1 = v2 card, ask for high capacity
        ldi     200
        phi     sBC             ; ACMD41 attempts, roughly 10 s at most
SI7:    ldptr   sWP,A_ZERO
        ldi     55
        call    SDCMD
        call    SDDESEL
        ldptr   sWP,SDHCS
        ldn     sWP
        lbz     SI8
        ldptr   sWP,A_HCS
        lbr     SI9
SI8:    ldptr   sWP,A_ZERO
SI9:    ldi     41
        call    SDCMD
        call    SDDESEL
        ldptr   sWP,SDR1
        ldn     sWP
        lbz     SIOK            ; R1 = 00: ready
        ghi     sBC
        smi     1
        phi     sBC
        lbnz    SI7
        ldi     03h
        rtn
SIOK:   ldptr   sWP,SDHCS
        ldn     sWP
        lbz     SISC            ; v1: standard capacity
        ldptr   sWP,A_ZERO
        ldi     58
        call    SDCMD
        lbnz    SIE4
        ldptr   sWP,SDOCR
        ldi     4
        call    SDRN
        call    SDDESEL
        ldptr   sWP,SDOCR
        ldn     sWP
        ani     40h             ; CCS: 1 = block addressing
        lbz     SISC
        ldi     2
        plo     sRS
        lbr     SIDN
SIE4:   call    SDDESEL
        ldi     04h
        rtn
SISC:   ldptr   sWP,A_512
        ldi     16
        call    SDCMD
        plo     sRS
        call    SDDESEL
        glo     sRS
        lbnz    SIE6
        ldi     1
        plo     sRS
SIDN:   ldptr   sWP,SDTYPE
        glo     sRS
        str     sWP
        ldi     0
        rtn
SIE6:   ldi     06h
        rtn

; SDENSURE: run SDINIT unless the card is already initialised.  D = 0 ok.
SDENSURE: ldptr sWP,SDTYPE
        ldn     sWP
        lbz     SDINIT          ; tail call: its RTN returns to our caller
        ldi     0
        rtn

; ---- SDREAD: block SDLBA -> M(RF).., RF += 512 ----------------------------------
SDREAD: call    SDENSURE
        lbz     SDR0
        rtn
SDR0:   call    SDARGB
        ldptr   sWP,SDARG
        ldi     17
        call    SDCMD
        lbz     SDR1A
        ldi     11h
        lbr     SDRE
SDR1A:  ldi     255
        phi     sBC             ; polls for the data token
SDR2:   ldi     0FFh
        call    SDBYTE
        plo     sRS
        xri     0FEh
        lbz     SDR3            ; FE = data token
        glo     sRS
        xri     0FFh
        lbnz    SDRT            ; neither FF nor FE: error token
        ghi     sBC
        smi     1
        phi     sBC
        lbnz    SDR2
        ldi     12h
        lbr     SDRE
SDRT:   ldi     13h
        lbr     SDRE
SDR3:   call    SDF256
        call    SDF256
        ldi     0FFh
        call    SDBYTE          ; CRC16, not checked
        ldi     0FFh
        call    SDBYTE
        ldi     0
SDRE:   plo     sRS             ; common exit: deselect, return the code
        call    SDDESEL
        glo     sRS
        rtn

; ---- SDWRITE: M(RF).. (512 bytes) -> block SDLBA, RF += 512 ------------------------
SDWRITE: call   SDENSURE
        lbz     SDW0
        rtn
SDW0:   call    SDARGB
        ldptr   sWP,SDARG
        ldi     24
        call    SDCMD
        lbz     SDW1
        ldi     21h
        lbr     SDRE
SDW1:   ldi     0FFh
        call    SDBYTE          ; one idle byte
        ldi     0FEh
        call    SDBYTE          ; data token
        call    SDW256
        call    SDW256
        ldi     0FFh
        call    SDBYTE          ; two dummy CRC bytes
        ldi     0FFh
        call    SDBYTE
        ldi     0FFh
        call    SDBYTE          ; data response xxx00101
        ani     1Fh
        xri     05h
        lbnz    SDWE
        ldi     8
        phi     sWP
        ldi     0
        plo     sWP             ; busy: up to 2048 polls, about 2 s
SDW2:   ldi     0FFh
        call    SDBYTE
        lbnz    SDW3            ; DO high again: the card is done
        dec     sWP
        glo     sWP
        lbnz    SDW2
        ghi     sWP
        lbnz    SDW2
        ldi     23h
        lbr     SDRE
SDW3:   ldi     0
        lbr     SDRE
SDWE:   ldi     22h
        lbr     SDRE

