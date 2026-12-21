; fat16.inc - load BASIC.BIN from the root of a FAT16 volume to 4000h and run it.
; Read only. 8.3 name, fragmented files OK, partitioned or unpartitioned card.
; Uses SDREAD from sdrom.inc. Entry: LBR FBOOT (vector 002Eh). D = error on exit:
;   E1 no boot signature  E2 not FAT16/512  E3 file not found
;   E4 file empty/too big  E5 chain ends early   (other codes: SD driver)
FLOAD   equ     4000h
FMAX    equ     7Bh             ; high byte of the largest file (4000h-BAFFh)
FW      equ     0BD20h          ; workspace, above the SD driver's BD00-BD0F
FPART   equ     FW+0            ; 4 byte block numbers, big endian
FFAT    equ     FW+4
FDATA   equ     FW+8
FROOT   equ     FW+12
FSPC    equ     FW+16           ; sectors per cluster
FCLU    equ     FW+17           ; 2 bytes, big endian
FSEC    equ     FW+19           ; sectors still to load
FDST    equ     FW+20           ; 2 bytes
FCNT    equ     FW+22           ; root sectors left / sectors left in cluster

        org     1000h
FNAME:  db      "BASIC   BIN"

FBOOT:  ldptr   10,FPART
        ldi     4               ; FPART = 0
        plo     11
FB0:    ldi     0
        str     10
        inc     10
        dec     11
        glo     11
        lbnz    FB0
        call    CPYLBA
        db      FPART&0FFh
        call    RDBUF
        lbnz    FERR
        ldptr   10,SDBUF+1FEh
        lda     10
        xri     55h
        lbnz    FE1
        ldn     10
        xri     0AAh
        lbnz    FE1
        ldptr   10,SDBUF        ; a jump opcode here means no partition table
        ldn     10
        xri     0EBh
        lbz     FBPB
        ldn     10
        xri     0E9h
        lbz     FBPB
        ldptr   10,SDBUF+1C6h   ; partition 1 start, little endian
        ldptr   11,FPART+3
        ldi     4
        plo     12
FB1:    lda     10
        str     11
        dec     11
        dec     12
        glo     12
        lbnz    FB1
        call    CPYLBA
        db      FPART&0FFh
        call    RDBUF
        lbnz    FERR
FBPB:   ldptr   10,SDBUF+0Bh    ; bytes per sector = 0200h
        lda     10
        lbnz    FE2
        lda     10
        xri     2
        lbnz    FE2
        ldptr   11,FSPC
        lda     10              ; 0Dh sectors per cluster
        str     11
        lda     10              ; 0Eh reserved sectors -> 12
        plo     12
        lda     10
        phi     12
        lda     10              ; 10h number of FATs -> 13.0
        plo     13
        lda     10              ; 11h root entries -> 14 is reserved, use 15
        plo     15
        lda     10
        phi     15
        ldptr   10,SDBUF+16h    ; sectors per FAT -> 11
        lda     10
        plo     11
        ldn     10
        phi     11
        ghi     11
        lbnz    FB2
        glo     11
        lbz     FE2             ; zero: this is FAT32
FB2:    call    CPY4            ; FFAT = FPART + reserved
        db      FPART&0FFh, FFAT&0FFh
        call    ADD16
        db      FFAT&0FFh
        call    CPY4            ; FROOT = FFAT + nfats * fatsize
        db      FFAT&0FFh, FROOT&0FFh
        ghi     11
        phi     12
        glo     11
        plo     12
FB3:    call    ADD16
        db      FROOT&0FFh
        dec     13
        glo     13
        lbnz    FB3
        ldi     4               ; 12 = root entries / 16
        plo     13
FB4:    ghi     15
        shr
        phi     15
        glo     15
        shrc
        plo     15
        dec     13
        glo     13
        lbnz    FB4
        ghi     15
        phi     12
        glo     15
        plo     12
        ldptr   10,FCNT
        glo     15
        str     10              ; root sectors (< 256)
        call    CPY4            ; FDATA = FROOT + root sectors
        db      FROOT&0FFh, FDATA&0FFh
        call    ADD16
        db      FDATA&0FFh

; ---- scan the root directory ----------------------------------------------
FDIR:   call    CPYLBA
        db      FROOT&0FFh
        call    RDBUF
        lbnz    FERR
        ldptr   10,SDBUF        ; 10 = entry
        ldi     16
        plo     13
FD1:    ldn     10
        lbz     FE3             ; end of directory
        glo     10
        plo     11
        ghi     10
        phi     11              ; 11 = compare pointer
        ldptr   12,FNAME
        ldi     11
        plo     15
        sex     11
FD2:    lda     12
        xor
        lbnz    FD3
        inc     11
        dec     15
        glo     15
        lbnz    FD2
        ldn     11              ; attribute: not a directory or label
        ani     18h
        lbz     FFOUND
FD3:    sex     rSP
        glo     10
        adi     32
        plo     10
        ghi     10
        adci    0
        phi     10
        dec     13
        glo     13
        lbnz    FD1
        ldi     1
        plo     12
        ldi     0
        phi     12
        call    ADD16
        db      FROOT&0FFh
        ldptr   10,FCNT
        ldn     10
        smi     1
        str     10
        lbnz    FDIR
        lbr     FE3

FFOUND: sex     rSP
        glo     10
        adi     26
        plo     10
        ghi     10
        adci    0
        phi     10
        ldptr   11,FCLU+1
        lda     10              ; first cluster
        str     11
        dec     11
        lda     10
        str     11
        lda     10              ; size, 4 bytes little endian
        plo     12
        lda     10
        phi     12
        lda     10
        lbnz    FE4
        ldn     10
        lbnz    FE4
        ghi     12              ; sectors = (size + 511) / 512
        smi     FMAX
        lbdf    FE4
        glo     12
        adi     0FFh
        ghi     12
        adci    1
        shr
        lbz     FE4
        plo     12
        ldptr   11,FSEC         ; ldptr uses D, so park the count first
        glo     12
        str     11
        inc     11
        ldi     FLOAD>>8
        str     11
        inc     11
        ldi     0
        str     11

; ---- load cluster by cluster ----------------------------------------------
FCL:    ldptr   10,FCLU
        lda     10
        phi     12
        ldn     10
        plo     12              ; 12 = cluster - 2
        dec     12
        dec     12
        call    CPY4
        db      FDATA&0FFh, SDLBAW&0FFh
        ldptr   10,FSPC
        ldn     10
        plo     13
        ldptr   11,FCNT
        glo     13
        str     11
FC1:    call    ADD16           ; LBA += (cluster-2), spc times
        db      SDLBAW&0FFh
        dec     13
        glo     13
        lbnz    FC1
        call    CPYLBA
        db      SDLBAW&0FFh
FC2:    ldptr   10,FDST
        lda     10
        phi     15
        ldn     10
        plo     15
        call    SDREAD
        lbnz    FERR
        ldptr   10,FDST
        ghi     15
        str     10
        inc     10
        glo     15
        str     10
        ldptr   10,FSEC
        ldn     10
        smi     1
        str     10
        lbz     FLOAD           ; whole file is in: run it
        call    SDINC
        ldptr   10,FCNT
        ldn     10
        smi     1
        str     10
        lbnz    FC2
        ; next cluster from the FAT
        call    CPY4
        db      FFAT&0FFh, SDLBAW&0FFh
        ldptr   10,FCLU
        ldn     10
        plo     12
        ldi     0
        phi     12
        call    ADD16
        db      SDLBAW&0FFh
        call    CPYLBA
        db      SDLBAW&0FFh
        call    RDBUF
        lbnz    FERR
        ldptr   10,FCLU+1
        ldn     10
        shl                     ; offset = low byte * 2
        plo     11
        ldi     SDBUF>>8
        adci    0
        phi     11
        lda     11              ; new low byte
        str     10
        dec     10
        ldn     11              ; new high byte
        str     10
        xri     0FFh
        lbnz    FC3
        inc     10
        ldn     10
        smi     0F8h
        lbdf    FE5
FC3:    lbr     FCL

FE1:    ldi     0E1h
        lbr     FERR
FE2:    ldi     0E2h
        lbr     FERR
FE3:    sex     rSP
        ldi     0E3h
        lbr     FERR
FE4:    ldi     0E4h
        lbr     FERR
FE5:    ldi     0E5h
FERR:   plo     15
        call    PUTS
        db      "BOOT ERR ",0
        glo     15
        call    PHEX2
        call    CRLF
        lbr     WARM

; ---- helpers. Inline bytes are offsets into the FW page --------------------
SDLBAW  equ     FW+24           ; block number being built
RDBUF:  ldptr   15,SDBUF
        lbr     SDREAD          ; returns to our caller
; CPY4 src,dst : copy a 4 byte number inside FW
CPY4:   ldi     FW>>8
        phi     8
        phi     9
        lda     rLNK
        plo     8
        lda     rLNK
        plo     9
CP4:    ldi     4
        plo     10
CP41:   lda     8
        str     9
        inc     9
        dec     10
        glo     10
        lbnz    CP41
        rtn
; CPYLBA src : SDLBA = FW number
CPYLBA: ldi     FW>>8
        phi     8
        lda     rLNK
        plo     8
        ldptr   9,SDLBA
        lbr     CP4
; ADD16 dst : FW number += register 12
ADD16:  ldi     FW>>8
        phi     8
        lda     rLNK
        adi     3
        plo     8
        sex     8
        glo     12
        add
        str     8
        dec     8
        ghi     12
        adc
        str     8
        dec     8
        ldi     0
        adc
        str     8
        dec     8
        ldi     0
        adc
        str     8
        sex     rSP
        rtn
