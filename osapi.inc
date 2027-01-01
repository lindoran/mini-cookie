; ============================================================================
;  osapi.inc - the OS interface in the boot ROM.  Included by
;  emulator/bootrom.asm, which builds the table (and checks every address), and
;  by basic/basic.asm, which calls through it.
;
;  0100  'M' 'C'   signature
;  0102  version   raised whenever entries are added
;  0103  one LBR per entry.  APPEND ONLY: an address never moves or changes
;        meaning, so an image runs on any ROM of its version or later.
;
;  OS_SCALL and OS_SRET are the SCRT call and return: load them into R4 and R5.
;  The others are SCRT calls; registers and errors are described in
;  basic/console.inc, emulator/sdrom.inc, fs.inc, fpmath.inc, numlib.inc and fsline.inc.
;  Version 1: console, SD, files.  Version 2: floating point and numbers.
;  Version 3: line input, end of file, register-keeping character output.
;  FOUT prints through NUMOUT (memlayout.inc): the caller sets it to LBR <print D>.
; ============================================================================
OSJT            equ     0100h
OSSIG1          equ     'M'
OSSIG2          equ     'C'
OSVER           equ     3

OS_SCALL       equ     00103h
OS_SRET        equ     00106h
OS_CONOUT      equ     00109h
OS_CONIN       equ     0010Ch
OS_CONBRK      equ     0010Fh
OS_CONCLR      equ     00112h
OS_CONPUTS     equ     00115h
OS_CONHEX2     equ     00118h
OS_SYNC        equ     0011Bh
OS_SDINIT      equ     0011Eh
OS_SDREAD      equ     00121h
OS_SDWRITE     equ     00124h
OS_SDINC       equ     00127h
OS_FSMOUNT     equ     0012Ah
OS_FSOPEN      equ     0012Dh
OS_FSGETC      equ     00130h
OS_FSPUTC      equ     00133h
OS_FSREAD      equ     00136h
OS_FSWRITE     equ     00139h
OS_FSCLOSE     equ     0013Ch
OS_FSDELETE    equ     0013Fh
OS_FSDIRFIRST  equ     00142h
OS_FSDIRNEXT   equ     00145h
OS_FSNAME      equ     00148h
OS_FADD        equ     0014Bh
OS_FSUB        equ     0014Eh
OS_FMUL        equ     00151h
OS_FDIV        equ     00154h
OS_MOV5        equ     00157h
OS_F1LD        equ     0015Ah
OS_F2LD        equ     0015Dh
OS_F1ST        equ     00160h
OS_F1TO2       equ     00163h
OS_FZERO1      equ     00166h
OS_FNEG        equ     00169h
OS_ITOF        equ     0016Ch
OS_FTOU        equ     0016Fh
OS_FTOI        equ     00172h
OS_FCMP        equ     00175h
OS_FINT        equ     00178h
OS_ATOF        equ     0017Bh
OS_FOUT        equ     0017Eh
OS_DIV10       equ     00181h
OS_FSGETLN     equ     00184h
OS_FSEOF       equ     00187h
OS_FSOUTC      equ     0018Ah

; ---- file layer error codes (D) ---------------------------------------------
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
