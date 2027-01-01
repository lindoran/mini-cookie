; ============================================================================
;  sdtest.asm - bit-bang SPI driver for the mini-cookie SD port (OUT 7 / EF1),
;  written exactly as ../doc/sd-interface.md describes it, plus a self-checking test.
;
;    OUT 7 byte:  D0 = CS asserted, D1 = SCK, D2 = MOSI        MISO = EF1 (B1)
;    one OUT per edge, SPI mode 0, MSB first.  Table bytes come from M(R8).
;
;  Entry 8000: init the card, read block 3 into 4000 (chip B window, page 0),
;              check the bank interplay, write block 5, read it back, verify.
;  Entry 8003: READ1 - read block 3 again (card already initialised); used to
;              time one block in the emulator.
;  Runs from chip A (8000-FFFF).  The sector buffer (4000) is in the banked window.
;  Registers: R7 = command pointer, R8 = OUT table, R9.0 shift out, RA.0 shift in,
;  RB.0 bit count, RC counter, RD scratch (R1 / token), RF buffer pointer.
;  The console routines clobber R9 and RF.0, so nothing lives there across a print.
; ============================================================================
        cpu     1802

BUFP    equ     4000h           ; 512-byte sector buffer in the chip B window

        org     8000h
        lbr     START           ; 8000: full test
        lbr     READ1           ; 8003: single block read
        include "testlib.inc"   ; CHK

ldvar   macro   v               ; RF = address of a variable
        ldi     (v)>>8
        phi     0Fh
        ldi     (v)&0FFh
        plo     0Fh
        endm

savr1   macro   v               ; store RD.0 (R1 left there by SDCMD) in a variable
        ldvar   v
        glo     0Dh
        str     0Fh
        endm

cmdptr  macro   v               ; R7 = command table
        ldi     (v)>>8
        phi     7
        ldi     (v)&0FFh
        plo     7
        endm

; ---------------------------------------------------------------------------
;  SDBYTE: D = byte to send, returns D = byte received.  CS stays asserted.
;  Kept on one page: B1 is a short branch.
; ---------------------------------------------------------------------------
        org     8100h
SDBYTE: plo     9               ; R9.0 = outgoing byte
        ldi     0
        plo     0Ah             ; RA.0 = incoming byte
        ldi     8
        plo     0Bh             ; RB.0 = bit count
        ldi     SDTMP>>8
        phi     8
SDB1:   ldi     SDTMP&0FFh
        plo     8               ; R8 -> table
        glo     9
        shl                     ; DF = next bit (MSB first)
        plo     9
        ldi     0
        shlc                    ; D = bit
        shl
        shl                     ; D = bit << 2  (MOSI)
        ori     01h             ; CS asserted, SCK low
        str     8
        inc     8
        ori     02h             ; same, SCK high
        str     8
        dec     8
        sex     8
        out     7               ; SCK low, MOSI = bit  (R8++)
        out     7               ; SCK high: card samples MOSI, MISO now valid
        sex     rSP
        glo     0Ah
        shl
        plo     0Ah             ; make room for the new bit
        b1      SDB2            ; EF1 branches when MISO = 1
        lbr     SDB3
SDB2:   glo     0Ah
        ori     01h
        plo     0Ah
SDB3:   dec     0Bh
        glo     0Bh
        lbnz    SDB1
        glo     0Ah
        rtn

; ---------------------------------------------------------------------------
;  SDCLK: D = number of clocks sent with CS deasserted and MOSI high; leaves
;  the port at 04 (deselected, SCK low, MOSI high).
; ---------------------------------------------------------------------------
SDCLK:  plo     0Ch
        ldi     SDTMP>>8
        phi     8
        ldi     SDTMP&0FFh
        plo     8
        ldi     04h
        str     8
        inc     8
        ldi     06h
        str     8
        dec     8
SDK1:   sex     8
        out     7               ; SCK low
        out     7               ; SCK high
        sex     rSP
        ldi     SDTMP&0FFh
        plo     8
        dec     0Ch
        glo     0Ch
        lbnz    SDK1
        ldi     04h
        str     rSP
        out     7
        dec     rSP
        rtn

; SDDESEL: deselect the card and clock one idle byte.
SDDESEL: ldi    04h
        str     rSP
        out     7
        dec     rSP
        ldi     8
        call    SDCLK
        rtn

; ---------------------------------------------------------------------------
;  SDCMD: R7 -> 6-byte command.  Returns D = R1 (FF = no response in 16 bytes),
;  RD.0 also holds it.  CS is left asserted for any trailing response bytes.
; ---------------------------------------------------------------------------
SDCMD:  ldi     6
        plo     0Ch
SDC1:   lda     7
        call    SDBYTE
        dec     0Ch
        glo     0Ch
        lbnz    SDC1
        ldi     16
        plo     0Ch
SDC2:   ldi     0FFh
        call    SDBYTE
        plo     0Dh
        ani     80h
        lbz     SDC3            ; top bit 0 = R1
        dec     0Ch
        glo     0Ch
        lbnz    SDC2
SDC3:   glo     0Dh
        rtn

; SDRN: read D bytes into M(R7)++ (clocking FF).
SDRN:   plo     0Ch
SDN1:   ldi     0FFh
        call    SDBYTE
        str     7
        inc     7
        dec     0Ch
        glo     0Ch
        lbnz    SDN1
        rtn

; SDBLD: D = command byte; builds [cmd, BLK(4), 01] in CMDB and points R7 at it.
SDBLD:  plo     0Dh
        cmdptr  CMDB
        glo     0Dh
        str     7
        inc     7
        ldi     BLK>>8
        phi     8
        ldi     BLK&0FFh
        plo     8
        lda     8
        str     7
        inc     7
        lda     8
        str     7
        inc     7
        lda     8
        str     7
        inc     7
        lda     8
        str     7
        inc     7
        ldi     01h
        str     7
        cmdptr  CMDB
        rtn

; SDINIT: 80 clocks, CMD0, CMD8, CMD55+ACMD41 until ready, CMD58.  Results in R1A.. / RESP8 / OCR.
SDINIT: ldi     80
        call    SDCLK
        cmdptr  C_CMD0
        call    SDCMD
        savr1   R1A
        call    SDDESEL
        cmdptr  C_CMD8
        call    SDCMD
        savr1   R1B
        cmdptr  RESP8
        ldi     4
        call    SDRN
        call    SDDESEL
INI2:   cmdptr  C_CMD55
        call    SDCMD
        call    SDDESEL
        cmdptr  C_ACMD41
        call    SDCMD
        savr1   R1C
        call    SDDESEL
        ldvar   TRIES
        ldn     0Fh
        adi     1
        str     0Fh
        smi     200
        lbz     INI3            ; give up after 200 tries
        ldvar   R1C
        ldn     0Fh
        lbnz    INI2            ; still idle: ask again
INI3:   cmdptr  C_CMD58
        call    SDCMD
        savr1   R1D
        cmdptr  OCR
        ldi     4
        call    SDRN
        call    SDDESEL
        rtn

; SDREAD: block number in BLK (HC cards: block number).  Reads 512 bytes to BUFP, CRC16 to CRCB.  D = 0 ok.
SDREAD: ldi     51h
        call    SDBLD
        call    SDCMD
        lbnz    SDRE
        ldi     255
        plo     0Ch
SDR1:   ldi     0FFh
        call    SDBYTE
        plo     0Dh
        xri     0FEh
        lbz     SDR2            ; data token
        glo     0Dh
        xri     0FFh
        lbnz    SDRT            ; neither FF nor FE: error token
        dec     0Ch
        glo     0Ch
        lbnz    SDR1
        ldi     0F0h            ; timed out waiting for FE
        lbr     SDRE
SDRT:   ldi     0F1h
        lbr     SDRE
SDR2:   ldvar   BUFP
        call    SDF256          ; data phase: unrolled read loop, 2 x 256 bytes
        call    SDF256
        cmdptr  CRCB
        ldi     2
        call    SDRN
        ldi     0
SDRE:   plo     0Dh
        call    SDDESEL
        glo     0Dh
        rtn

; SDWRITE: writes the 512 bytes at BUFP to block BLK.  D = 0 ok.
SDWRITE: ldi    58h
        call    SDBLD
        call    SDCMD
        lbnz    SDRE
        ldi     0FFh
        call    SDBYTE          ; one idle byte
        ldi     0FEh
        call    SDBYTE          ; data token
        ldvar   BUFP
        ldi     2
        phi     0Ch
        ldi     0
        plo     0Ch
SDW1:   lda     0Fh
        call    SDBYTE
        dec     0Ch
        glo     0Ch
        lbnz    SDW1
        ghi     0Ch
        lbnz    SDW1
        ldi     0FFh
        call    SDBYTE
        ldi     0FFh
        call    SDBYTE          ; two dummy CRC bytes
        ldi     0FFh
        call    SDBYTE          ; data response xxx00101
        ani     1Fh
        xri     05h
        lbnz    SDWE
        ldi     255
        plo     0Ch
SDW2:   ldi     0FFh
        call    SDBYTE
        lbnz    SDW3            ; card released DO: done
        dec     0Ch
        glo     0Ch
        lbnz    SDW2
        ldi     0F2h            ; busy for too long
        lbr     SDRE
SDW3:   ldi     0
        lbr     SDRE
SDWE:   ldi     0F3h            ; data response not "accepted"
        lbr     SDRE

; SETB: D = bank value (OUT 5).  R2 points at a free byte; OUT increments it.
SETB:   str     rSP
        out     5
        dec     rSP
        rtn

; SETBLK: D = block number (0-255); BLK = 00 00 00 D
SETBLK: plo     0Dh
        ldvar   BLK
        ldi     0
        str     0Fh
        inc     0Fh
        str     0Fh
        inc     0Fh
        str     0Fh
        inc     0Fh
        glo     0Dh
        str     0Fh
        rtn

; ---------------------------------------------------------------------------
READ1:  ldi     3
        call    SETBLK
        call    SDREAD
        plo     0Dh
        call    PUTS
        db      "READ1 R=",0
        glo     0Dh
        call    PHEX2
        call    CRLF
        lbr     DONE

START:  ldvar   FAILS
        ldi     0
        str     0Fh
        ldvar   TRIES
        ldi     0
        str     0Fh
        call    PUTS
        db      "SD TEST",13,10,0
        call    SDINIT

        ldvar   R1A
        ldn     0Fh
        smi     01h
        call    CHK
        db      "CMD0 -> R1 01 (idle)",13,10,0
        ldvar   R1B
        ldn     0Fh
        smi     01h
        call    CHK
        db      "CMD8 -> R1 01",13,10,0
        ldvar   RESP8+2
        ldn     0Fh
        smi     01h
        call    CHK
        db      "CMD8 echoes voltage range 01",13,10,0
        ldvar   RESP8+3
        ldn     0Fh
        smi     0AAh
        call    CHK
        db      "CMD8 echoes check pattern AA",13,10,0
        ldvar   R1C
        ldn     0Fh
        call    CHK
        db      "ACMD41 -> R1 00 (ready)",13,10,0
        ldvar   OCR
        ldn     0Fh
        smi     0C0h
        call    CHK
        db      "CMD58 OCR: powered up, CCS = 1 (block addressing)",13,10,0

        ldi     0
        call    SETB            ; page 0 in the window
        ldi     3
        call    SETBLK
        call    SDREAD
        call    CHK
        db      "CMD17 block 3 -> 512 bytes into 4000",13,10,0
        ldvar   BUFP
        ldn     0Fh
        smi     03h
        call    CHK
        db      "block 3 byte 000 = 03",13,10,0
        ldvar   BUFP+1
        ldn     0Fh
        smi     04h
        call    CHK
        db      "block 3 byte 001 = 04",13,10,0
        ldvar   BUFP+1FFh
        ldn     0Fh
        smi     02h
        call    CHK
        db      "block 3 byte 1FF = 02",13,10,0

        ldi     1
        call    SETB            ; page 1 now shows in the window
        ldvar   BUFP
        ldn     0Fh
        xri     03h             ; zero would mean block 3 is still visible
        lbnz    P1OK
        ldi     1
        lbr     P1C
P1OK:   ldi     0
P1C:    call    CHK
        db      "page 1 shows different RAM at 4000 than page 0",13,10,0
        ldi     4
        call    SETBLK
        call    SDREAD          ; fills page 1
        call    CHK
        db      "CMD17 block 4 into page 1",13,10,0
        ldi     0
        call    SETB
        ldvar   BUFP
        ldn     0Fh
        smi     03h
        call    CHK
        db      "page 0 still holds block 3",13,10,0
        ldi     1
        call    SETB
        ldvar   BUFP
        ldn     0Fh
        smi     04h
        call    CHK
        db      "page 1 holds block 4",13,10,0

        ldi     0
        call    SETB
        ldvar   BUFP            ; fill with (offset & FF) ^ 5A
        ldi     2
        phi     0Ch
        ldi     0
        plo     0Ch
FILL:   glo     0Fh
        xri     5Ah
        str     0Fh
        inc     0Fh
        dec     0Ch
        glo     0Ch
        lbnz    FILL
        ghi     0Ch
        lbnz    FILL
        ldi     5
        call    SETBLK
        call    SDWRITE
        call    CHK
        db      "CMD24 block 5 accepted, data response, busy released",13,10,0

        ldvar   BUFP            ; wipe the buffer
        ldi     2
        phi     0Ch
        ldi     0
        plo     0Ch
WIPE:   ldi     0
        str     0Fh
        inc     0Fh
        dec     0Ch
        glo     0Ch
        lbnz    WIPE
        ghi     0Ch
        lbnz    WIPE
        call    SDREAD          ; still BLK = 5
        call    CHK
        db      "CMD17 block 5 read back",13,10,0

        ldvar   BUFP            ; compare all 512 bytes, OR the differences into RA.0
        ldi     2
        phi     0Ch
        ldi     0
        plo     0Ch
        plo     0Ah
CMPL:   glo     0Fh
        xri     5Ah
        str     rSP
        ldn     0Fh
        sm                      ; D = expected - actual
        str     rSP
        glo     0Ah
        or
        plo     0Ah
        inc     0Fh
        dec     0Ch
        glo     0Ch
        lbnz    CMPL
        ghi     0Ch
        lbnz    CMPL
        glo     0Ah
        call    CHK
        db      "block 5 read back identical to what was written",13,10,0

        call    PUTS
        db      "OCR=",0
        ldvar   OCR
        ldn     0Fh
        call    PHEX2
        ldvar   OCR+1
        ldn     0Fh
        call    PHEX2
        ldvar   OCR+2
        ldn     0Fh
        call    PHEX2
        ldvar   OCR+3
        ldn     0Fh
        call    PHEX2
        call    PUTS
        db      " ACMD41 tries=",0
        ldvar   TRIES
        ldn     0Fh
        call    PHEX2
        call    PUTS
        db      " FAILS=",0
        ldvar   FAILS
        ldn     0Fh
        call    PHEX2
        call    CRLF
        lbr     DONE

; ---- SDF256: read 256 data bytes to M(RF)++ with MOSI held high (the data phase of CMD17).
;  Per bit: OUT (SCK low), OUT (SCK high), SHL, then OR in MISO via BN1.  Table SDTBL = 05 07 x 8
;  walks R8 through the 16 OUTs of one byte.  Sits on its own page: BN1/BNZ are short branches.
bitm    macro
        out     7
        out     7
        shl
        bn1     $+4
        ori     01h
        endm

        org     9000h
SDF256: ldi     SDTBL>>8
        phi     8
        ldi     0
        plo     0Ch             ; 256 bytes
        sex     8
SDF1:   ldi     SDTBL&0FFh
        plo     8
        ldi     0               ; D accumulates the byte
        bitm
        bitm
        bitm
        bitm
        bitm
        bitm
        bitm
        bitm
        str     0Fh
        inc     0Fh
        dec     0Ch
        glo     0Ch
        bnz     SDF1
        sex     rSP
        rtn

; ---- command tables (CRC byte: CMD0 and CMD8 need the real CRC7, the rest don't) ----
C_CMD0:   db    40h,00h,00h,00h,00h,95h
C_CMD8:   db    48h,00h,00h,01h,0AAh,87h
C_CMD55:  db    77h,00h,00h,00h,00h,01h
C_ACMD41: db    69h,40h,00h,00h,00h,01h
C_CMD58:  db    7Ah,00h,00h,00h,00h,01h

; ---- variables (chip A) ----
        org     8F20h
SDTBL:  db      05h,07h,05h,07h,05h,07h,05h,07h,05h,07h,05h,07h,05h,07h,05h,07h
        org     8F00h
SDTMP:  db      0,0,0,0         ; OUT table; must not cross a page
CMDB:   db      0,0,0,0,0,0
BLK:    db      0,0,0,0
RESP8:  db      0,0,0,0
OCR:    db      0,0,0,0
CRCB:   db      0,0
R1A:    db      0
R1B:    db      0
R1C:    db      0
R1D:    db      0
TRIES:  db      0
FAILS:  db      0

        org     9100h
        include "../basic/console.inc"
        end
