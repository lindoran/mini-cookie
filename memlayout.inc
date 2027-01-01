; ============================================================================
;  memlayout.inc - every RAM address used by the ROM (emulator/bootrom.asm and
;  includes) and by BASIC (basic/). Change addresses here and nowhere else.
;  Not here: ROM entry points, field offsets and
;  sizes, and the stand-alone test programs.
;  The two programs share this file, so its names are visible to both (asl
;  ignores case).
; ============================================================================

; Layout: 0000-37FF ROM, 3800-3FFF display (later), 4000-7FFF program, arrays and
; numeric variables (chip B, bank 0), 8000- BASIC image, then the string heap (from
; the first page after the image, set in basic.asm) up to STRTOP, then workspace.

; ---- program window, 4000-7FFF ----------------------------------------------
PROG    equ     4000h           ; program text, grows up
ARYTOP  equ     7A00h           ; arrays grow down from here towards the program
VARS    equ     7A00h           ; 286 numeric variables, 5 bytes each

; ---- BASIC image -------------------------------------------------------------
BASORG  equ     8000h           ; image; FBOOT loads here
STRTOP  equ     0EB00h          ; string heap ends here (= SVARS, workspace begins)

; ---- BASIC stacks ------------------------------------------------------------
CSTK    equ     0FB00h          ; control stack, FB00-FCFF
ESTK    equ     0FD00h          ; expression stack, FD00-FDFF
STKTOP  equ     0FFFFh          ; BASIC CPU stack top, grows down to FE00

; ---- ROM file layer (fs.inc), F300-F7FF -------------------------------------
FSBUF0  equ     0F300h
FSBUF1  equ     0F500h
FSW     equ     0F700h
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
FS_NB   equ     FSW+37h         ; 12 name buffer (BASIC writes it too)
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

; ---- number conversion (numlib.inc), F000-F03F ------------------------------
BV      equ     0F000h
ACC     equ     BV+00h          ; 5  accumulator for ATOF
N32     equ     BV+05h          ; 4  big endian 32 bit work value
DIGS    equ     BV+09h          ; 10 decimal digits, most significant first
KEXP    equ     BV+13h          ; decimal exponent bookkeeping (signed byte)
SGNF    equ     BV+14h          ; sign flag (00 / 80)
NDIG    equ     BV+15h          ; number of significant digits
IDX     equ     BV+16h          ; loop index
EXPV    equ     BV+17h          ; E exponent (signed byte)
NETV    equ     BV+18h          ; net power of ten (signed byte)
DGT     equ     BV+19h          ; digit being accumulated
FLG     equ     BV+1Ah          ; scratch flags
SAVTP   equ     BV+1Bh          ; 2  saved text pointer
OBUF    equ     BV+20h          ; 24 number text under construction
TMPF    equ     BV+38h          ; 5  scratch FP value
NUMOUT  equ     BV+3Dh          ; 3  LBR to the caller's character output

; ---- BASIC state and buffers, F040-F22F -------------------------------------
BS      equ     0F040h
PEND    equ     BS+00h          ; 2 address of the end marker record (FF FF)
CURL    equ     BS+02h          ; 2 current line record (0 = immediate mode)
CSP     equ     BS+04h          ; 2 control stack pointer
ESPV    equ     BS+06h          ; 2 expression stack pointer
LINENO  equ     BS+08h          ; 2
VADR    equ     BS+0Bh          ; 2 address of the variable being assigned / FOR variable
TMPW    equ     BS+0Dh          ; 2
COL     equ     BS+0Fh
EPTR    equ     BS+10h          ; 2 control stack entry in use
PFLAG   equ     BS+12h
LIMF    equ     BS+13h          ; 5 FOR limit   (LIMF and STEPF must stay adjacent)
STEPF   equ     BS+18h          ; 5 FOR step
SAVR7   equ     BS+1Eh          ; 2
VADR2   equ     BS+20h          ; 2
LSTLO   equ     BS+22h          ; 2 LIST range
LSTHI   equ     BS+24h          ; 2
NEGF    equ     BS+26h
LNLEN   equ     BS+28h
LENV    equ     BS+2Ah
RELM    equ     BS+2Bh
POWN    equ     BS+2Ch
TOKV    equ     BS+2Dh
OUTMODE equ     BS+2Eh          ; 0 = console, 1 = file (channel in OUTCH), 2 = STR$
FERRV   equ     BS+2Fh          ; first file error while saving
TRAMP   equ     BS+30h          ; 3 bytes of RAM code: LBR target
RNDSEED   equ     BS+34h          ; 4 RND state, never zero
RNDTMP    equ     BS+38h          ; 4 RND scratch
SQX     equ     BS+3Ch          ; 5 SQR argument
MX      equ     BS+41h          ; 5 SIN..EXP (trans.inc): series variable
MY      equ     BS+46h          ; 5
MN      equ     BS+4Bh          ; 5 multiple taken out of the argument
MPTR    equ     BS+50h          ; 2 constant table pointer
MCNT    equ     BS+52h          ; 1
MFL     equ     BS+53h          ; 1
POWX     equ     BS+54h          ; 5 ^ base
POWY     equ     BS+59h          ; 5 ^ exponent
POWF     equ     BS+5Eh          ; 1 ^ result sign
SCOL    equ     BS+60h          ; PRINT#: the screen column, kept meanwhile
OUTCH   equ     BS+61h          ; channel written when OUTMODE = 1
INFLG   equ     BS+62h          ; INPUT is reading a file
DCH     equ     BS+63h          ; its channel
OSAVE   equ     BS+64h          ; OUTMODE kept by STR$
OMODE   equ     BS+65h          ; OPEN: 0 read, 1 write
LNS_CH  equ     BS+68h          ; FSGETLN (ROM, fsline.inc): channel
LNS_MODE equ    BS+69h          ; 0 text, 1 data
LNS_LEN equ     BS+6Ah
LNS_ANY equ     BS+6Bh          ; something was read
LNS_PTR equ     BS+6Ch          ; 2 buffer
IBUF    equ     0F100h
TBUF    equ     0F180h
DBUF    equ     0F200h          ; directory entry / file name scratch
FNB     equ     0F220h          ; 16 byte file name text

; ---- machine code ------------------------------------------------------------
; Not used by the ROM or BASIC: room for small BLOADed routines.
USERML  equ     0F230h          ; 208 bytes, F230-F2FF
USEREND equ     0F300h

; ---- SD -----------------------------------------------------------------------
SDW     equ     0FA00h          ; SD workspace (page aligned)
SDBUF   equ     SDW-200h        ; boot scratch sector
SDLBA   equ     SDW+00h         ; 4 bytes, big endian
SDTYPE  equ     SDW+04h         ; 0 = not initialised, 1 = SDSC, 2 = SDHC
SDARG   equ     SDW+05h         ; 4 bytes, command argument
SDOCR   equ     SDW+09h         ; 4 bytes, OCR / CMD8 echo
SDR1    equ     SDW+0Dh         ; last R1
SDHCS   equ     SDW+0Eh         ; 1 = v2 card (ask for high capacity)
SDCNT   equ     SDW+0Fh         ; boot: sectors left

; ---- FBOOT (fat16.inc) ------------------------------------------------------
FLOAD   equ     BASORG          ; where FBOOT loads the file
FMAX    equ     ((STRTOP-FLOAD)>>8)&0FEh ; size limit, in pages (even: whole sectors)
FW      equ     0FA20h          ; workspace, above the SD driver's FA00-FA0F
FPART   equ     FW+0            ; 4 byte block numbers, big endian
FFAT    equ     FW+4
FDATA   equ     FW+8
FROOT   equ     FW+12
FSPC    equ     FW+16           ; sectors per cluster
FCLU    equ     FW+17           ; 2 bytes, big endian
FSEC    equ     FW+19           ; sectors still to load
FDST    equ     FW+20           ; 2 bytes
FCNT    equ     FW+22           ; root sectors left / sectors left in cluster
SDLBAW  equ     FW+24           ; block number being built

; ---- floating point work area (fpmath.inc) ----------------------------------
MW      equ     0FA40h
FP1     equ     MW+0
FP2     equ     MW+8
XS      equ     MW+16           ; unpacked: sign, exp, 4 mantissa, guard
XE      equ     MW+17
XM      equ     MW+18
XG      equ     MW+22
YS      equ     MW+24
YE      equ     MW+25
YM      equ     MW+26
MM      equ     MW+32           ; 5 bytes: multiplicand / remainder

; ---- string descriptors and state, EB00-EFFF -------------------------------------
SVARS   equ     0EB00h          ; 286 descriptors [len][addr hi][addr lo]
TSTK    equ     0EE60h          ; 32 temporary descriptors (must follow SVARS)
TSTKEND equ     0EEC0h
SLEN    equ     0EEC0h          ; STR$ length
VTYPE   equ     0EEC1h          ; type of the last value: 0 number, 1 string
LTYPE   equ     0EEC2h          ; type of the LET / INPUT target
FRE     equ     0EEC4h          ; 2 first free heap byte
TSP     equ     0EEC6h          ; 2 temporary stack pointer
SSTART  equ     0EEC8h
SCNT    equ     0EEC9h
ARYBOT  equ     0EECAh          ; 2 lowest array block (arrays grow down from HEAPTOP)
PKADR   equ     0EECCh          ; 2 POKE / BLOAD / BSAVE address
AID     equ     0EECEh          ; 2 array name = address of the scalar of that name
SBUF    equ     0EED0h          ; STR$ / CHR$ scratch
SIZB    equ     0EEE0h          ; 8 dimension sizes while creating
DREC    equ     0EEE8h          ; 2 READ: record being read
DPTR    equ     0EEEAh          ; 2 next byte to look at, 0 = start of record
DMODE   equ     0EEECh          ; 1 = just after an item, inside a DATA list
ATYPE   equ     0EEF0h
ANDIM   equ     0EEF1h
IDXBUF  equ     0EEF2h          ; 8 subscripts
ATOT    equ     0EEFAh          ; 2 size of the new block
AUTOF   equ     0EEFCh          ; 1 = undimensioned use: every size is 11
VBUF    equ     0EF00h          ; VAL: zero terminated copy (256)

; ---- the code compares only high bytes of these: they must stay page aligned
        if ((PROG|ARYTOP|BASORG|STRTOP|CSTK|ESTK|SVARS)&0FFh)<>0
        error "memlayout.inc: page alignment"
        endif
