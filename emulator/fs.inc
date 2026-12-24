; ============================================================================
;  fs.inc - FAT16 file layer for MON8K (mini-cookie).  Included after fpmath.inc.
;
;  Root directory only, 8.3 names, 512 byte sectors, FAT16 (superfloppy or MBR
;  partition 1).  Long file name entries are skipped.  Writes are write-through:
;  every FAT change goes to all FAT copies at once and every full data sector
;  goes to the card as soon as it is full; the directory entry (size, first
;  cluster) is updated by FSCLOSE.  A file that is not closed keeps size 0.
;  Files are written append-only from the start (opening for write replaces).
;
;  Call through the jump table (SCRT calls), so the code behind it can move:
;
;    1700h FSMOUNT    (re)mount.  Other calls mount by themselves when needed.
;    1703h FSOPEN     RF = 11 byte name "NAME    EXT", RA.0 = channel (0/1),
;                     RA.1 = 0 read, 1 write (creates, replaces an existing file)
;    1706h FSGETC     RA.0 = channel.  DF=0: D = byte.  DF=1: D = error (08 = end of file)
;    1709h FSPUTC     RA.0 = channel, D = byte.  D = error
;    170Ch FSREAD     RA.0 = channel, RF = destination, RC = count.  On return
;                     RC = bytes read (less than asked at end of file), RF advanced
;    170Fh FSWRITE    RA.0 = channel, RF = source, RC = count
;    1712h FSCLOSE    RA.0 = channel
;    1715h FSDELETE   RF = 11 byte name
;    1718h FSDIRFIRST restart the directory listing
;    171Bh FSDIRNEXT  RF = 16 byte buffer: name(11), attribute, size (4, big endian).
;                     D = 08 when there are no more entries
;    171Eh FSNAME     RF = "name.ext" (zero terminated, any case) -> 11 byte name at
;                     FS_NB, RF = FS_NB on return
;
;  Every call returns D = 0 for success.  Errors: 01 card/SD error (detail in FS_ERR),
;  02 not a FAT16 volume, 03 file not found, 04 bad channel, 05 channel already open,
;  06 disk full, 07 root directory full, 08 end of file, 09 channel not open,
;  0A (internal) end of directory, 0B bad name, 0C wrong mode, 0D damaged FAT chain.
;
;  RAM: FSBUF0/FSBUF1 data buffers, FSW state.  Metadata (FAT, directory) goes
;  through the SD driver's boot buffer SDBUF.  Clobbers R8-RD and RF.
; ============================================================================

fz      equ     15
fd      equ     13
fc      equ     12
fb      equ     11
fa      equ     10
f9      equ     9
f8      equ     8

FSBUF0  equ     0B000h
FSBUF1  equ     0B200h
FSW     equ     0B400h

FS_PART equ     FSW+00h         ; 4 volume start (block number)
FS_FAT  equ     FSW+04h         ; 4 first FAT
FS_ROOT equ     FSW+08h         ; 4 root directory
FS_DATA equ     FSW+0Ch         ; 4 cluster 2
FS_SPC  equ     FSW+10h         ; sectors per cluster
FS_SHIFT equ    FSW+11h         ; log2 of it
FS_NFAT equ     FSW+12h
FS_FSZ  equ     FSW+13h         ; 2 sectors per FAT
FS_RENT equ     FSW+15h         ; 2 root directory entries
FS_MAXC equ     FSW+17h         ; 2 highest valid cluster
FS_MNT  equ     FSW+19h
FS_ERR  equ     FSW+1Ah         ; last SD error
FS_MBV  equ     FSW+1Bh         ; SDBUF holds the sector in FS_MBL
FS_MBL  equ     FSW+1Ch         ; 4
FS_HINT equ     FSW+20h         ; 2 where the free cluster search starts
FS_DIX  equ     FSW+22h         ; 2 directory listing position
FS_FREEI equ    FSW+24h         ; 2 free directory slot found by LOOKUP
FS_NAMEP equ    FSW+26h         ; 2
FS_CH   equ     FSW+28h
FS_FCBP equ     FSW+29h         ; 2
FS_T4A  equ     FSW+2Bh         ; 4
FS_T4B  equ     FSW+2Fh         ; 4
FS_TC   equ     FSW+33h         ; 2
FS_TD   equ     FSW+35h         ; 2
FS_NB   equ     FSW+37h         ; 12 name buffer
FS_MODE equ     FSW+43h
FS_CUR  equ     FSW+44h         ; 2 directory index in LOOKUP
FS_AC   equ     FSW+46h         ; 2 ALLOC cursor
FS_AL   equ     FSW+48h         ; 2 ALLOC limit
FS_PH   equ     FSW+4Ah
FS_DC   equ     FSW+4Bh         ; 2 chain walk
FS_DN   equ     FSW+4Dh         ; 2
FS_TA   equ     FSW+4Fh         ; 2
FS_NC   equ     FSW+51h         ; 2
FS_SIC  equ     FSW+53h
FS_BYTE equ     FSW+54h
FS_RP   equ     FSW+55h         ; 2
FS_RC   equ     FSW+57h         ; 2
FS_RN   equ     FSW+59h         ; 2
FS_DP   equ     FSW+5Bh         ; 2 directory listing: caller's buffer
FS_MAG  equ     FSW+5Dh         ; 2 A5 5A once the state has been initialised
FS_FCB0 equ     FSW+60h         ; 32 bytes per channel
FB_FL   equ     0               ; bit0 open, bit1 write, bit2 buffer holds the current sector
FB_STC  equ     1               ; 2 first cluster
FB_CLU  equ     3               ; 2 current cluster
FB_SIZE equ     5               ; 4
FB_POS  equ     9               ; 4
FB_SIC  equ     13              ; sector within cluster (FF = none yet)
FB_DIX  equ     14              ; 2 directory index

E_DISK  equ     01h
E_FMT   equ     02h
E_NOFILE equ    03h
E_CHAN  equ     04h
E_OPEN  equ     05h
E_FULL  equ     06h
E_DFULL equ     07h
E_EOF   equ     08h
E_NOTOP equ     09h
E_DEND  equ     0Ah
E_NAME  equ     0Bh
E_MODE  equ     0Ch
E_CORR  equ     0Dh

stp     macro   reg,addr        ; store a 16 bit register (clobbers R8)
        ldptr   f8,addr
        ghi     reg
        str     f8
        inc     f8
        glo     reg
        str     f8
        endm
ldm     macro   reg,addr        ; load a 16 bit register (clobbers R8)
        ldptr   f8,addr
        lda     f8
        phi     reg
        ldn     f8
        plo     reg
        endm
fcbp    macro   reg,off         ; reg = address of field "off" of the current channel
        ldm     reg,FS_FCBP
        glo     reg
        adi     off
        plo     reg
        ghi     reg
        adci    0
        phi     reg
        endm

        org     1700h
FSVEC:  lbr     FSMOUNT
        lbr     FSOPEN
        lbr     FSGETC
        lbr     FSPUTC
        lbr     FSREAD
        lbr     FSWRITE
        lbr     FSCLOSE
        lbr     FSDELETE
        lbr     FSDIRFIRST
        lbr     FSDIRNEXT
        lbr     FSNAME

; ---- 32 bit helpers on big endian numbers in RAM --------------------------------------------
FCP4:    ldi     4               ; copy 4 bytes (FA) -> (FB)
        plo     fc
FCP4L:   lda     fa
        str     fb
        inc     fb
        dec     fc
        glo     fc
        lbnz    FCP4L
        rtn
ADD4:   glo     fa              ; (FA) += (FB)
        adi     3
        plo     fa
        ghi     fa
        adci    0
        phi     fa
        glo     fb
        adi     3
        plo     fb
        ghi     fb
        adci    0
        phi     fb
        ldi     4
        plo     fc
        adi     0
AD4L:   ldn     fb
        str     rSP
        ldn     fa
        adc
        str     fa
        dec     fa
        dec     fb
        dec     fc
        glo     fc
        lbnz    AD4L
        rtn
SUB4:   glo     fa              ; (FA) -= (FB)
        adi     3
        plo     fa
        ghi     fa
        adci    0
        phi     fa
        glo     fb
        adi     3
        plo     fb
        ghi     fb
        adci    0
        phi     fb
        ldi     4
        plo     fc
        smi     0
SB4L:   ldn     fb
        str     rSP
        ldn     fa
        smb
        str     fa
        dec     fa
        dec     fb
        dec     fc
        glo     fc
        lbnz    SB4L
        rtn
ADDI4:  glo     fa              ; (FA) += FC (16 bit)
        adi     3
        plo     fa
        ghi     fa
        adci    0
        phi     fa
        glo     fc
        str     rSP
        ldn     fa
        add
        str     fa
        dec     fa
        ghi     fc
        str     rSP
        ldn     fa
        adc
        str     fa
        dec     fa
        ldn     fa
        adci    0
        str     fa
        dec     fa
        ldn     fa
        adci    0
        str     fa
        rtn
CMP4:   ldi     4               ; D = 0 equal, 1 (FA) < (FB), 2 (FA) > (FB)
        plo     fc
CM4L:   lda     fb
        str     rSP
        lda     fa
        sm
        lbnz    CM4D
        dec     fc
        glo     fc
        lbnz    CM4L
        ldi     0
        rtn
CM4D:   lbnf    CM4G
        ldi     2
        rtn
CM4G:   ldi     1
        rtn
SHR4:   ldn     fa              ; (FA) >>= 1
        shr
        str     fa
        inc     fa
        ldn     fa
        shrc
        str     fa
        inc     fa
        ldn     fa
        shrc
        str     fa
        inc     fa
        ldn     fa
        shrc
        str     fa
        rtn

; ---- SD sector access --------------------------------------------------------------------------
DSKERR: plo     fc              ; D = SD error code
        ldptr   fb,FS_ERR
        glo     fc
        str     fb
        ldi     E_DISK
DSKOK:  rtn
; MBLOAD: FA = 4 byte block number.  Makes SDBUF hold it.
MBLOAD: stp     fa,FS_TA
        ldptr   fb,FS_MBV
        ldn     fb
        lbz     MBL1
        ldptr   fb,FS_MBL
        call    CMP4
        lbz     DSKOK           ; already there (D = 0)
MBL1:   ldm     fa,FS_TA
        ldptr   fb,FS_MBL
        call    FCP4
        ldptr   fb,FS_MBV
        ldi     0
        str     fb
        ldm     fa,FS_TA
        ldptr   fb,SDLBA
        call    FCP4
        ldptr   fz,SDBUF
        call    SDREAD
        lbnz    DSKERR
        ldptr   fb,FS_MBV
        ldi     1
        str     fb
        ldi     0
        rtn
; WRSB: write SDBUF to the block number at FA
WRSB:   ldptr   fb,SDLBA
        call    FCP4
        ldptr   fz,SDBUF
        call    SDWRITE
        lbnz    DSKERR
        rtn
MBWRITE: ldptr  fa,FS_MBL       ; write SDBUF back where it came from
        lbr     WRSB

; ---- mount --------------------------------------------------------------------------------------
FSMOUNT: ldptr  fb,FS_MNT
        ldi     0
        str     fb
        ldptr   fb,FS_MBV
        ldi     0
        str     fb
        ldptr   fb,FS_FCB0+FB_FL        ; both channels closed
        ldi     0
        str     fb
        ldptr   fb,FS_FCB0+20h+FB_FL
        ldi     0
        str     fb
        ldptr   fb,FS_PART
        ldi     0
        str     fb
        inc     fb
        str     fb
        inc     fb
        str     fb
        inc     fb
        str     fb
        ldptr   fa,FS_PART
        call    MBLOAD
        lbnz    MNTX
        ldptr   fa,SDBUF+1FEh
        lda     fa
        xri     55h
        lbnz    MNTF
        ldn     fa
        xri     0AAh
        lbnz    MNTF
        ldptr   fa,SDBUF
        ldn     fa
        xri     0EBh
        lbz     MNT2
        ldn     fa
        xri     0E9h
        lbz     MNT2
        ldptr   fa,SDBUF+1C2h           ; partition type must be FAT16
        ldn     fa
        xri     04h
        lbz     MNT1
        ldn     fa
        xri     06h
        lbz     MNT1
        ldn     fa
        xri     0Eh
        lbnz    MNTF
MNT1:   ldptr   fa,SDBUF+1C6h           ; start block, little endian
        ldptr   fb,FS_PART+3
        lda     fa
        str     fb
        dec     fb
        lda     fa
        str     fb
        dec     fb
        lda     fa
        str     fb
        dec     fb
        lda     fa
        str     fb
        ldptr   fa,FS_PART
        call    MBLOAD
        lbnz    MNTX
MNT2:   ldptr   fa,SDBUF+0Bh
        lda     fa
        lbnz    MNTF
        lda     fa
        xri     2
        lbnz    MNTF
        ldptr   fb,FS_SPC
        lda     fa
        str     fb
        lda     fa                      ; reserved sectors
        plo     fc
        lda     fa
        phi     fc
        stp     fc,FS_TC
        ldptr   fb,FS_NFAT
        lda     fa
        str     fb
        ldptr   fb,FS_RENT+1
        lda     fa
        str     fb
        ldptr   fb,FS_RENT
        lda     fa
        str     fb
        ldptr   fb,FS_T4A               ; total sectors, 16 bit field (big endian in T4A)
        ldi     0
        str     fb
        inc     fb
        str     fb
        inc     fb
        inc     fa
        lda     fa
        phi     fc
        dec     fa
        dec     fa
        lda     fa
        plo     fc
        inc     fa
        ghi     fc
        str     fb
        inc     fb
        glo     fc
        str     fb
        ldptr   fa,SDBUF+16h            ; sectors per FAT
        lda     fa
        plo     fc
        ldn     fa
        phi     fc
        ghi     fc
        lbnz    MNT3
        glo     fc
        lbz     MNTF                    ; 0: FAT32
MNT3:   stp     fc,FS_FSZ
        ldptr   fa,FS_T4A+2             ; totsec16 == 0 -> use the 32 bit field at 20h
        lda     fa
        lbnz    MNT4
        ldn     fa
        lbnz    MNT4
        ldptr   fa,SDBUF+20h
        ldptr   fb,FS_T4A+3
        lda     fa
        str     fb
        dec     fb
        lda     fa
        str     fb
        dec     fb
        lda     fa
        str     fb
        dec     fb
        lda     fa
        str     fb
MNT4:   ldptr   fa,FS_PART              ; FAT = PART + reserved
        ldptr   fb,FS_FAT
        call    FCP4
        ldm     fc,FS_TC
        ldptr   fa,FS_FAT
        call    ADDI4
        ldptr   fa,FS_FAT               ; ROOT = FAT + nfats * fatsize
        ldptr   fb,FS_ROOT
        call    FCP4
        ldptr   fa,FS_NFAT
        ldn     fa
        plo     fd
MNT5:   glo     fd
        lbz     MNT6
        ldm     fc,FS_FSZ
        ldptr   fa,FS_ROOT
        call    ADDI4
        dec     fd
        lbr     MNT5
MNT6:   ldptr   fa,FS_ROOT              ; DATA = ROOT + root entries / 16
        ldptr   fb,FS_DATA
        call    FCP4
        ldm     fc,FS_RENT
        ldi     4
        plo     fd
MNT7:   ghi     fc
        shr
        phi     fc
        glo     fc
        shrc
        plo     fc
        dec     fd
        glo     fd
        lbnz    MNT7
        ldptr   fa,FS_DATA
        call    ADDI4
        ldptr   fa,FS_SPC               ; shift = log2(sectors per cluster)
        ldn     fa
        lbz     MNTF
        plo     fd
        ldi     0
        plo     fc
MNT8:   glo     fd
        xri     1
        lbz     MNT9
        glo     fd
        ani     1
        lbnz    MNTF                    ; not a power of two
        glo     fd
        shr
        plo     fd
        inc     fc
        lbr     MNT8
MNT9:   ldptr   fb,FS_SHIFT
        glo     fc
        str     fb
        ldptr   fa,FS_DATA              ; clusters = (total - (DATA - PART)) >> shift
        ldptr   fb,FS_T4B
        call    FCP4
        ldptr   fa,FS_T4B
        ldptr   fb,FS_PART
        call    SUB4
        ldptr   fa,FS_T4A
        ldptr   fb,FS_T4B
        call    SUB4
        ldptr   fa,FS_SHIFT
        ldn     fa
        plo     fd
MNT10:  glo     fd
        lbz     MNT11
        ldptr   fa,FS_T4A
        call    SHR4
        dec     fd
        lbr     MNT10
MNT11:  ldptr   fa,FS_T4A
        lda     fa
        lbnz    MNT12
        lda     fa
        lbnz    MNT12
        lda     fa                      ; clusters < 65536
        phi     fc
        ldn     fa
        plo     fc
        ghi     fc
        smi     0FFh
        lbnf    MNT13
        glo     fc
        smi     0F5h
        lbnf    MNT13
MNT12:  ldi     0FFh                    ; more than FAT16 can address: use the maximum, 65524
        phi     fc
        ldi     0F4h
        plo     fc
MNT13:  ghi     fc                      ; FAT12 volumes have fewer than 4085 clusters
        smi     0Fh
        lbnf    MNTF
        lbnz    MNT14
        glo     fc
        smi     0F5h
        lbnf    MNTF
MNT14:  inc     fc                      ; highest cluster number = clusters + 1
        stp     fc,FS_MAXC
        ldptr   fb,FS_HINT
        ldi     0
        str     fb
        inc     fb
        ldi     2
        str     fb
        ldptr   fb,FS_DIX
        ldi     0
        str     fb
        inc     fb
        str     fb
        ldptr   fb,FS_MNT
        ldi     1
        str     fb
        ldi     0
MNTX:   rtn
MNTF:   ldi     E_FMT
        rtn
ENSMNT: call    FSCHK
        ldptr   fb,FS_MNT
        ldn     fb
        lbz     FSMOUNT
        ldi     0
        rtn

; ---- clusters and the FAT ---------------------------------------------------------------------------
; CLBA: FC = cluster -> FS_T4A = block number of its first sector
CLBA:   glo     fc
        smi     2
        plo     fc
        ghi     fc
        smbi    0
        phi     fc
        ldptr   fa,FS_T4A
        ldi     0
        str     fa
        inc     fa
        str     fa
        inc     fa
        ghi     fc
        str     fa
        inc     fa
        glo     fc
        str     fa
        ldptr   fa,FS_SHIFT
        ldn     fa
        plo     fd
CL1:    glo     fd
        lbz     CL2
        ldptr   fa,FS_T4A+3
        ldn     fa
        shl
        str     fa
        dec     fa
        ldn     fa
        shlc
        str     fa
        dec     fa
        ldn     fa
        shlc
        str     fa
        dec     fa
        ldn     fa
        shlc
        str     fa
        dec     fd
        lbr     CL1
CL2:    ldptr   fa,FS_T4A
        ldptr   fb,FS_DATA
        lbr     ADD4
; FATSEC: FS_TD = cluster -> SDBUF holds its FAT sector (copy 0), FS_T4B = that block, FA = entry address
FATSEC: ldptr   fa,FS_FAT
        ldptr   fb,FS_T4B
        call    FCP4
        ldm     fc,FS_TD
        ghi     fc
        plo     fc
        ldi     0
        phi     fc
        ldptr   fa,FS_T4B
        call    ADDI4
        ldptr   fa,FS_T4B
        call    MBLOAD
        lbnz    FATX
        ldm     fc,FS_TD
        glo     fc
        shl
        plo     fa
        ldi     0
        shlc
        adi     SDBUF>>8
        phi     fa
        ldi     0
FATX:   rtn
; FATGET: FC = cluster -> FC = its FAT entry
FATGET: stp     fc,FS_TD
        call    FATSEC
        lbnz    FATX
        lda     fa
        plo     fc
        ldn     fa
        phi     fc
        ldi     0
        rtn
; FATSET: FC = cluster, FD = new value; written to every FAT copy
FATSET: stp     fc,FS_TD
        stp     fd,FS_TC
        call    FATSEC
        lbnz    FATX
        ldm     fd,FS_TC
        glo     fd
        str     fa
        inc     fa
        ghi     fd
        str     fa
        ldptr   fa,FS_T4B
        call    WRSB
        lbnz    FATX
        ldptr   fa,FS_NFAT
        ldn     fa
        smi     1
        plo     fd
        ldptr   fb,FS_TC
        glo     fd
        str     fb
FSL:    ldptr   fb,FS_TC
        ldn     fb
        lbz     DSKOK
        smi     1
        str     fb
        ldm     fc,FS_FSZ
        ldptr   fa,FS_T4B
        call    ADDI4
        ldptr   fa,FS_T4B
        call    WRSB
        lbnz    FATX
        lbr     FSL
; ALLOC: -> FC = a free cluster, marked end of chain.  D = E_FULL when there is none
ALLOC:  ldm     fc,FS_HINT
        stp     fc,FS_AC
        ldm     fc,FS_MAXC
        stp     fc,FS_AL
        ldptr   fb,FS_PH
        ldi     1
        str     fb
AL1:    ldm     fc,FS_AL
        ldm     fd,FS_AC
        glo     fd
        str     rSP
        glo     fc
        sm
        ghi     fd
        str     rSP
        ghi     fc
        smb                             ; limit - cursor
        lbnf    ALPH                    ; cursor passed the limit
        ldm     fc,FS_AC
        call    FATGET
        lbnz    FATX
        ghi     fc
        lbnz    ALNX
        glo     fc
        lbz     ALFND
ALNX:   ldm     fc,FS_AC
        inc     fc
        stp     fc,FS_AC
        lbr     AL1
ALFND:  ldm     fc,FS_AC
        ldi     0FFh
        phi     fd
        plo     fd
        call    FATSET
        lbnz    FATX
        ldm     fc,FS_AC
        inc     fc
        stp     fc,FS_HINT
        dec     fc
        ldi     0
        rtn
ALPH:   ldptr   fb,FS_PH
        ldn     fb
        xri     1
        lbnz    ALFUL
        ldi     2
        str     fb
        ldi     0
        phi     fc
        ldi     2
        plo     fc
        stp     fc,FS_AC
        ldm     fc,FS_HINT
        dec     fc
        stp     fc,FS_AL
        lbr     AL1
ALFUL:  ldi     E_FULL
        rtn

; ---- root directory --------------------------------------------------------------------------------------
; DIRGET: FC = entry index -> FA = entry in SDBUF.  D = E_DEND past the last slot
DIRGET: stp     fc,FS_TD
        ldm     fd,FS_RENT
        glo     fd
        str     rSP
        glo     fc
        sm
        ghi     fd
        str     rSP
        ghi     fc
        smb
        lbdf    DGEND
        ldptr   fa,FS_ROOT
        ldptr   fb,FS_T4B
        call    FCP4
        ldm     fc,FS_TD
        ldi     4
        plo     fd
DG1:    ghi     fc
        shr
        phi     fc
        glo     fc
        shrc
        plo     fc
        dec     fd
        glo     fd
        lbnz    DG1
        ldptr   fa,FS_T4B
        call    ADDI4
        ldptr   fa,FS_T4B
        call    MBLOAD
        lbnz    FATX
        ldm     fc,FS_TD
        glo     fc
        ani     0Fh
        plo     fd
        shr
        shr
        shr
        adi     SDBUF>>8
        phi     fa
        glo     fd
        shl
        shl
        shl
        shl
        shl
        plo     fa
        ldi     0
        rtn
DGEND:  ldi     E_DEND
        rtn
; LOOKUP: FS_NAMEP -> D = 0: FS_CUR = index, FA = entry.  D = E_NOFILE: FS_FREEI = free slot (or FFFF)
LOOKUP: ldptr   fb,FS_FREEI
        ldi     0FFh
        str     fb
        inc     fb
        str     fb
        ldi     0
        phi     fc
        plo     fc
        stp     fc,FS_CUR
LK1:    ldm     fc,FS_CUR
        call    DIRGET
        lbz     LK2
        xri     E_DEND
        lbz     LKNF
        xri     E_DEND                  ; a disk error: give it back
        rtn
LK2:    ldn     fa
        lbz     LKEND
        xri     0E5h
        lbz     LKFRE
        glo     fa
        adi     0Bh
        plo     fb
        ghi     fa
        adci    0
        phi     fb
        ldn     fb
        ani     08h                     ; volume label or long name part
        lbnz    LKNX
        ldm     fd,FS_NAMEP
        ldi     11
        plo     fc
LK3:    lda     fd
        str     rSP
        lda     fa
        xor
        lbnz    LKNX
        dec     fc
        glo     fc
        lbnz    LK3
        glo     fa
        smi     11
        plo     fa
        ghi     fa
        smbi    0
        phi     fa
        ldi     0
        rtn
LKFRE:  ldptr   fb,FS_FREEI
        ldn     fb
        xri     0FFh
        lbnz    LKNX
        ldm     fc,FS_CUR
        stp     fc,FS_FREEI
        lbr     LKNX
LKEND:  ldptr   fb,FS_FREEI
        ldn     fb
        xri     0FFh
        lbnz    LKNF
        ldm     fc,FS_CUR
        stp     fc,FS_FREEI
        lbr     LKNF
LKNX:   ldm     fc,FS_CUR
        inc     fc
        stp     fc,FS_CUR
        lbr     LK1
LKNF:   ldi     E_NOFILE
        rtn
; DELENT: FA = entry in SDBUF (just looked up).  Frees the cluster chain, marks the entry deleted.
DELENT: glo     fa
        adi     26
        plo     fb
        ghi     fa
        adci    0
        phi     fb
        lda     fb
        plo     fc
        ldn     fb
        phi     fc
        stp     fc,FS_DC
        ldi     0E5h
        str     fa
        call    MBWRITE                 ; directory first: a crash leaves lost clusters, not a bad name
        lbnz    FATX
DE1:    ldm     fc,FS_DC
        ghi     fc
        lbnz    DE2
        glo     fc
        smi     2
        lbnf    DE9
DE2:    ghi     fc
        xri     0FFh
        lbnz    DE3
        glo     fc
        smi     0F0h
        lbdf    DE9
DE3:    call    FATGET
        lbnz    FATX
        stp     fc,FS_DN
        ldm     fc,FS_DC
        ldi     0
        phi     fd
        plo     fd
        call    FATSET
        lbnz    FATX
        ldm     fc,FS_DN
        stp     fc,FS_DC
        lbr     DE1
DE9:    ldptr   fb,FS_HINT
        ldi     0
        str     fb
        inc     fb
        ldi     2
        str     fb
        ldi     0
        rtn

; ---- channels --------------------------------------------------------------------------------------------------
; FSCHK: first call after power-up: clear the state (RAM is random at reset)
FSCHK:  ldptr   fb,FS_MAG
        lda     fb
        xri     0A5h
        lbnz    FSC1
        ldn     fb
        xri     5Ah
        lbz     FSC9
FSC1:   ldptr   fb,FS_MAG
        ldi     0A5h
        str     fb
        inc     fb
        ldi     5Ah
        str     fb
        ldptr   fb,FS_MNT
        ldi     0
        str     fb
        ldptr   fb,FS_MBV
        ldi     0
        str     fb
        ldptr   fb,FS_FCB0+FB_FL
        ldi     0
        str     fb
        ldptr   fb,FS_FCB0+20h+FB_FL
        ldi     0
        str     fb
FSC9:   rtn
SELCH:  glo     fa
        plo     fd
        call    FSCHK
        glo     fd
        plo     fa
        glo     fa
        smi     2
        lbdf    SCERR
        glo     fa
        plo     fd
        ldptr   fb,FS_CH
        glo     fd
        str     fb
        shl
        shl
        shl
        shl
        shl
        adi     FS_FCB0&0FFh
        plo     fc
        ldi     FS_FCB0>>8
        phi     fc
        stp     fc,FS_FCBP
        ldi     0
        rtn
SCERR:  ldi     E_CHAN
        rtn
BUFHI:  ldptr   fb,FS_CH                ; D = high byte of this channel's data buffer
        ldn     fb
        shl
        adi     FSBUF0>>8
        rtn
; BUFPTR: FA = address in the channel buffer of the byte at the file position
BUFPTR: fcbp    fb,FB_POS+2
        lda     fb
        ani     1
        plo     fd
        lda     fb
        plo     fa
        call    BUFHI
        str     rSP
        glo     fd
        add
        phi     fa
        rtn
; INCPOS: position += 1; at a sector boundary the buffer is no longer valid
INCPOS: fcbp    fa,FB_POS
        ldi     0
        phi     fc
        ldi     1
        plo     fc
        call    ADDI4
        fcbp    fb,FB_POS+3
        ldn     fb
        lbnz    IPX
        dec     fb
        ldn     fb
        ani     1
        lbnz    IPX
        fcbp    fb,FB_FL
        ldn     fb
        ani     0FBh
        str     fb
IPX:    rtn
; SECADDR: FS_T4A = block number of the channel's current sector
SECADDR: fcbp   fb,FB_CLU
        lda     fb
        phi     fc
        ldn     fb
        plo     fc
        call    CLBA
        fcbp    fb,FB_SIC
        ldn     fb
        plo     fc
        ldi     0
        phi     fc
        ldptr   fa,FS_T4A
        lbr     ADDI4
; LOADSEC: read the next sector of the file into the channel buffer
LOADSEC: fcbp   fb,FB_SIC
        ldn     fb
        adi     1
        plo     fd
        ldptr   fb,FS_SIC
        glo     fd
        str     fb
        ldptr   fa,FS_SPC
        ldn     fa
        str     rSP
        ldn     fb
        xor
        lbnz    LS1
        fcbp    fb,FB_CLU               ; next cluster of the chain
        lda     fb
        phi     fc
        ldn     fb
        plo     fc
        call    FATGET
        lbnz    FATX
        ghi     fc
        lbnz    LS0
        glo     fc
        smi     2
        lbnf    LSBAD
LS0:    ghi     fc
        xri     0FFh
        lbnz    LS00
        glo     fc
        smi     0F0h
        lbdf    LSBAD
LS00:   fcbp    fb,FB_CLU
        ghi     fc
        str     fb
        inc     fb
        glo     fc
        str     fb
        ldptr   fb,FS_SIC
        ldi     0
        str     fb
LS1:    ldptr   fb,FS_SIC
        ldn     fb
        plo     fd
        fcbp    fb,FB_SIC
        glo     fd
        str     fb
        call    SECADDR
        ldptr   fa,FS_T4A
        ldptr   fb,SDLBA
        call    FCP4
        call    BUFHI
        phi     fz
        ldi     0
        plo     fz
        call    SDREAD
        lbnz    DSKERR
        fcbp    fb,FB_FL
        ldn     fb
        ori     4
        str     fb
        ldi     0
        rtn
LSBAD:  ldi     E_CORR
        rtn

; ---- open -----------------------------------------------------------------------------------------------------------
FSOPEN: stp     fz,FS_NAMEP
        ghi     fa
        plo     fd
        ldptr   fb,FS_MODE
        glo     fd
        str     fb
        call    SELCH
        lbnz    FOX
        fcbp    fb,FB_FL
        ldn     fb
        ani     1
        lbz     FO1
        ldi     E_OPEN
FOX:    rtn
FO1:    call    ENSMNT
        lbnz    FOX
        call    LOOKUP
        plo     fd
        ldptr   fb,FS_MODE
        ldn     fb
        lbnz    FOW
        glo     fd                      ; ---- read
        lbnz    FOX2
        glo     fa
        adi     0Bh
        plo     fb
        ghi     fa
        adci    0
        phi     fb
        ldn     fb
        ani     10h                     ; a directory
        lbnz    FONF
        glo     fa
        adi     26
        plo     fb
        ghi     fa
        adci    0
        phi     fb
        lda     fb
        plo     fc
        lda     fb
        phi     fc
        ldptr   f9,FS_T4A+3
        lda     fb
        str     f9
        dec     f9
        lda     fb
        str     f9
        dec     f9
        lda     fb
        str     f9
        dec     f9
        lda     fb
        str     f9
        call    FCBINIT
        ldi     0
        rtn
FONF:   ldi     E_NOFILE
FOX2:   glo     fd
        lbnz    FOX3
        ldi     E_NOFILE
        rtn
FOX3:   glo     fd
        rtn
FOW:    glo     fd                      ; ---- write: replace an existing file
        lbnz    FOW1
        call    DELENT
        lbnz    FOX
        ldm     fc,FS_CUR
        stp     fc,FS_FREEI
        lbr     FOW2
FOW1:   glo     fd
        xri     E_NOFILE
        lbnz    FOX3
FOW2:   ldm     fc,FS_FREEI
        ghi     fc
        xri     0FFh
        lbnz    FOW3
        ldi     E_DFULL
        rtn
FOW3:   stp     fc,FS_CUR
        call    DIRGET
        lbnz    FOX
        ldm     fd,FS_NAMEP
        ghi     fa
        phi     fb
        glo     fa
        plo     fb
        ldi     11
        plo     fc
FOW4:   lda     fd
        str     fb
        inc     fb
        dec     fc
        glo     fc
        lbnz    FOW4
        ldi     20h                     ; archive
        str     fb
        inc     fb
        ldi     20
        plo     fc
FOW5:   ldi     0
        str     fb
        inc     fb
        dec     fc
        glo     fc
        lbnz    FOW5
        glo     fa                      ; dates: 1 Jan 2000 (no clock)
        adi     16
        plo     fb
        ghi     fa
        adci    0
        phi     fb
        call    SETDATE
        glo     fa
        adi     18
        plo     fb
        ghi     fa
        adci    0
        phi     fb
        call    SETDATE
        glo     fa
        adi     24
        plo     fb
        ghi     fa
        adci    0
        phi     fb
        call    SETDATE
        call    MBWRITE
        lbnz    FOX
        ldptr   f9,FS_T4A               ; size 0, cluster 0
        ldi     0
        str     f9
        inc     f9
        str     f9
        inc     f9
        str     f9
        inc     f9
        str     f9
        ldi     0
        phi     fc
        plo     fc
        call    FCBINIT
        fcbp    fb,FB_FL
        ldi     3
        str     fb
        ldi     0
        rtn
SETDATE: ldi    21h
        str     fb
        inc     fb
        ldi     28h
        str     fb
        rtn
; FCBINIT: FC = first cluster, FS_T4A = size, FS_CUR = directory index
FCBINIT: fcbp   fb,FB_FL
        ldi     1
        str     fb
        inc     fb
        ghi     fc
        str     fb
        inc     fb
        glo     fc
        str     fb
        inc     fb
        ghi     fc
        str     fb
        inc     fb
        glo     fc
        str     fb
        inc     fb
        ldptr   fa,FS_T4A
        call    FCP4
        ldi     0
        str     fb
        inc     fb
        str     fb
        inc     fb
        str     fb
        inc     fb
        str     fb
        inc     fb
        ldi     0FFh
        str     fb
        inc     fb
        stp     fb,FS_TA
        ldm     fc,FS_CUR
        ldm     fb,FS_TA
        ghi     fc
        str     fb
        inc     fb
        glo     fc
        str     fb
        rtn

; ---- read ------------------------------------------------------------------------------------------------------------------
FSGETC: call    SELCH
        lbnz    GCERR
        call    GETB
        rtn
GETB:   fcbp    fb,FB_FL
        ldn     fb
        ani     1
        lbz     GCNO
        ldn     fb
        ani     2
        lbnz    GCMODE
        fcbp    fa,FB_POS
        fcbp    fb,FB_SIZE
        call    CMP4
        smi     1
        lbnz    GCEOF
        fcbp    fb,FB_FL
        ldn     fb
        ani     4
        lbnz    GC2
        call    LOADSEC
        lbnz    GCERR
GC2:    call    BUFPTR
        ldptr   fb,FS_BYTE
        ldn     fa
        str     fb
        call    INCPOS
        ldptr   fb,FS_BYTE
        ldn     fb
        adi     0                       ; DF = 0
        rtn
GCNO:   ldi     E_NOTOP
        lbr     GCERR
GCMODE: ldi     E_MODE
        lbr     GCERR
GCEOF:  ldi     E_EOF
GCERR:  smi     0                       ; DF = 1, D unchanged
        rtn
FSREAD: stp     fz,FS_RP
        stp     fc,FS_RC
        ldptr   fb,FS_RN
        ldi     0
        str     fb
        inc     fb
        str     fb
        call    SELCH
        lbnz    FRX
FR1:    ldm     fc,FS_RC
        ghi     fc
        lbnz    FR2
        glo     fc
        lbz     FR9
FR2:    call    GETB
        lbdf    FR8
        plo     fc
        ldm     fd,FS_RP
        glo     fc
        str     fd
        inc     fd
        stp     fd,FS_RP
        ldm     fc,FS_RC
        dec     fc
        stp     fc,FS_RC
        ldm     fc,FS_RN
        inc     fc
        stp     fc,FS_RN
        lbr     FR1
FR8:    xri     E_EOF                   ; end of file is not an error here
        lbz     FR9
        xri     E_EOF
        lbr     FRX
FR9:    ldi     0
FRX:    plo     fd
        ldm     fz,FS_RP
        ldm     fc,FS_RN
        glo     fd
        rtn

; ---- write --------------------------------------------------------------------------------------------------------------------
FSPUTC: plo     fc
        ldptr   fb,FS_BYTE
        glo     fc
        str     fb
        call    SELCH
        lbnz    FPX
        lbr     PUTB
FPX:    rtn
PUTB:   fcbp    fb,FB_FL
        ldn     fb
        ani     1
        lbz     PNO
        ldn     fb
        ani     2
        lbz     PMODE
        ldn     fb
        ani     4
        lbnz    PB2
        call    NEWSEC
        lbnz    FPX
PB2:    call    BUFPTR
        ldptr   fb,FS_BYTE
        ldn     fb
        str     fa
        call    INCPOS
        fcbp    fa,FB_POS               ; size = position
        fcbp    fb,FB_SIZE
        call    FCP4
        fcbp    fb,FB_FL                ; INCPOS cleared the buffer flag at a sector end
        ldn     fb
        ani     4
        lbnz    PB3
        call    FLUSH                   ; the sector is full: write it now
        lbnz    FPX
PB3:    ldi     0
        rtn
PNO:    ldi     E_NOTOP
        rtn
PMODE:  ldi     E_MODE
        rtn
; FLUSH: write the channel buffer to its sector
FLUSH:  call    SECADDR
        ldptr   fa,FS_T4A
        ldptr   fb,SDLBA
        call    FCP4
        call    BUFHI
        phi     fz
        ldi     0
        plo     fz
        call    SDWRITE
        lbnz    DSKERR
        rtn
; NEWSEC: start a new, zeroed sector, allocating a cluster when needed
NEWSEC: fcbp    fb,FB_STC
        lda     fb
        lbnz    NS1
        ldn     fb
        lbnz    NS1
        call    ALLOC                   ; first cluster of the file
        lbnz    FPX
        fcbp    fb,FB_STC
        ghi     fc
        str     fb
        inc     fb
        glo     fc
        str     fb
        inc     fb
        ghi     fc
        str     fb
        inc     fb
        glo     fc
        str     fb
        ldptr   fb,FS_SIC
        ldi     0
        str     fb
        lbr     NS3
NS1:    fcbp    fb,FB_SIC
        ldn     fb
        adi     1
        plo     fd
        ldptr   fb,FS_SIC
        glo     fd
        str     fb
        ldptr   fa,FS_SPC
        ldn     fa
        str     rSP
        ldn     fb
        xor
        lbnz    NS3
        call    ALLOC                   ; next cluster, linked to the previous one
        lbnz    FPX
        stp     fc,FS_NC
        fcbp    fb,FB_CLU
        lda     fb
        phi     fc
        ldn     fb
        plo     fc
        ldm     fd,FS_NC
        call    FATSET
        lbnz    FPX
        ldm     fc,FS_NC
        fcbp    fb,FB_CLU
        ghi     fc
        str     fb
        inc     fb
        glo     fc
        str     fb
        ldptr   fb,FS_SIC
        ldi     0
        str     fb
NS3:    ldptr   fb,FS_SIC
        ldn     fb
        plo     fd
        fcbp    fb,FB_SIC
        glo     fd
        str     fb
        call    BUFHI
        phi     fa
        ldi     0
        plo     fa
        ldi     2
        phi     fc
        ldi     0
        plo     fc
NS4:    ldi     0
        str     fa
        inc     fa
        dec     fc
        ghi     fc
        lbnz    NS4
        glo     fc
        lbnz    NS4
        fcbp    fb,FB_FL
        ldn     fb
        ori     4
        str     fb
        ldi     0
        rtn
FSWRITE: stp    fz,FS_RP
        stp     fc,FS_RC
        call    SELCH
        lbnz    FPX
FW1:    ldm     fc,FS_RC
        ghi     fc
        lbnz    FW2
        glo     fc
        lbz     FW9
FW2:    ldm     fd,FS_RP
        lda     fd
        plo     fc
        stp     fd,FS_RP
        ldptr   fb,FS_BYTE
        glo     fc
        str     fb
        call    PUTB
        lbnz    FPX
        ldm     fc,FS_RC
        dec     fc
        stp     fc,FS_RC
        lbr     FW1
FW9:    ldi     0
        rtn

; ---- close --------------------------------------------------------------------------------------------------------------------------
FSCLOSE: call   SELCH
        lbnz    FPX
        fcbp    fb,FB_FL
        ldn     fb
        ani     1
        lbz     PNO
        ldn     fb
        ani     2
        lbz     FCL9                    ; read channel: just close
        ldn     fb
        ani     4
        lbz     FCL1
        call    FLUSH                   ; partly filled last sector
        lbnz    FPX
FCL1:   fcbp    fb,FB_STC
        lda     fb
        phi     fc
        ldn     fb
        plo     fc
        stp     fc,FS_TC
        fcbp    fa,FB_SIZE
        ldptr   fb,FS_T4A
        call    FCP4
        fcbp    fb,FB_DIX
        lda     fb
        phi     fc
        ldn     fb
        plo     fc
        call    DIRGET
        lbnz    FPX
        glo     fa
        adi     26
        plo     fb
        ghi     fa
        adci    0
        phi     fb
        ldm     fd,FS_TC
        glo     fd
        str     fb
        inc     fb
        ghi     fd
        str     fb
        inc     fb
        ldptr   f9,FS_T4A+3
        ldn     f9
        str     fb
        inc     fb
        dec     f9
        ldn     f9
        str     fb
        inc     fb
        dec     f9
        ldn     f9
        str     fb
        inc     fb
        dec     f9
        ldn     f9
        str     fb
        call    MBWRITE
        lbnz    FPX
FCL9:   fcbp    fb,FB_FL
        ldi     0
        str     fb
        rtn

; ---- delete, directory listing, names -----------------------------------------------------------------------------------------------
FSDELETE: stp   fz,FS_NAMEP
        call    ENSMNT
        lbnz    FPX
        call    LOOKUP
        lbnz    FPX
        lbr     DELENT
FSDIRFIRST: call ENSMNT
        lbnz    FPX
        ldptr   fb,FS_DIX
        ldi     0
        str     fb
        inc     fb
        str     fb
        rtn
FSDIRNEXT: stp  fz,FS_DP
        call    ENSMNT
        lbnz    FPX
DN1:    ldm     fc,FS_DIX
        call    DIRGET
        lbz     DN2
        xri     E_DEND
        lbz     DNEND
        xri     E_DEND
        rtn
DN2:    ldm     fc,FS_DIX
        inc     fc
        stp     fc,FS_DIX
        ldn     fa
        lbz     DNEND
        xri     0E5h
        lbz     DN1
        glo     fa
        adi     0Bh
        plo     fb
        ghi     fa
        adci    0
        phi     fb
        ldn     fb
        ani     08h
        lbnz    DN1
        ldm     fd,FS_DP
        ldi     12
        plo     fc
DN3:    lda     fa
        str     fd
        inc     fd
        dec     fc
        glo     fc
        lbnz    DN3
        glo     fa
        adi     16
        plo     fa
        ghi     fa
        adci    0
        phi     fa
        glo     fd
        adi     3
        plo     f9
        ghi     fd
        adci    0
        phi     f9
        lda     fa
        str     f9
        dec     f9
        lda     fa
        str     f9
        dec     f9
        lda     fa
        str     f9
        dec     f9
        lda     fa
        str     f9
        ldi     0
        rtn
DNEND:  ldi     E_EOF
        rtn
UPCASE: str     rSP
        smi     'a'
        lbnf    UPX
        smi     26
        lbdf    UPX
        ldn     rSP
        xri     20h
        rtn
UPX:    ldn     rSP
        rtn
FSNAME: ldptr   fb,FS_NB
        ldi     11
        plo     fc
FSN0:    ldi     ' '
        str     fb
        inc     fb
        dec     fc
        glo     fc
        lbnz    FSN0
        ldptr   fb,FS_NB
        ldi     8
        plo     fc
FSN1:    lda     fz
        lbz     FNOK
        plo     fd
        xri     '.'
        lbz     FSN3
        glo     fc
        lbz     FNERR
        glo     fd
        call    UPCASE
        str     fb
        inc     fb
        dec     fc
        lbr     FSN1
FSN3:    ldptr   fb,FS_NB+8
        ldi     3
        plo     fc
FSN4:    lda     fz
        lbz     FNOK
        plo     fd
        glo     fc
        lbz     FNERR
        glo     fd
        call    UPCASE
        str     fb
        inc     fb
        dec     fc
        lbr     FSN4
FNOK:   ldptr   fz,FS_NB
        ldi     0
        rtn
FNERR:  ldi     E_NAME
        rtn
