;  entry.inc - fixed entry points of the BASIC image, for BLOADed machine code.
;
;  The console, SD, file and FP entries pass on to the boot ROM (../osapi.inc).
;  Addresses never change: new entries are only added at the end (basic.asm
;  checks every one).  Call with the SCRT call BASIC uses (SEP R4 / DW address),
;  except E_COLD and E_WARM, which are jumps (LBR).
;
;  CALL addr[,arg] and USR(addr[,arg]) enter a routine by SCRT call with P = 3,
;  X = 2, RF = arg (16 bit, 0 if none).  It returns with SEP R5; USR reads RF as
;  signed.  Keep intact: R2 (stack: pop what you push), R4-R6 (SCRT), RE.0.
;  R7 and R1 are saved by BASIC.  Do not touch BASIC's RAM; open data files hold the
;  file channels.  A routine entered any other way, or one that does not return,
;  leaves with LBR E_WARM.
;  The entries below keep: R2 (stack, X), R3-R6 (SCRT), R7, RE.0 (bit time).
;  R1 counts keys seen while sending.  Assume everything else is clobbered
;  unless the routine's own source says otherwise (console.inc,
;  ../emulator/sdrom.inc, fpmath.inc, fs.inc).
;  Free RAM for code: USERML..USEREND (../memlayout.inc).
E_COLD      equ 8000h   ; cold start: clears the program
E_WARM      equ 8003h   ; warm start: keeps the program, closes files
E_CONOUT    equ 8006h   ; D = character to send (clobbers R9)
E_CONIN     equ 8009h   ; returns D = character (clobbers R9)
E_CONBRK    equ 800Ch   ; D <> 0: a key arrived while sending (clobbers RC, R1)
E_CONCLR    equ 800Fh   ; forget that key
E_CONPUTS   equ 8012h   ; zero terminated string follows the call inline
E_CONHEX2   equ 8015h   ; D as two hex digits (clobbers RF.0, R9)
E_SDINIT    equ 8018h
E_SDREAD    equ 801Bh   ; block SDLBA to M(RF)
E_SDWRITE   equ 801Eh   ; M(RF) to block SDLBA
E_SDINC     equ 8021h
E_FSMOUNT   equ 8024h
E_FSOPEN    equ 8027h
E_FSGETC    equ 802Ah
E_FSPUTC    equ 802Dh
E_FSREAD    equ 8030h
E_FSWRITE   equ 8033h
E_FSCLOSE   equ 8036h
E_FSDELETE  equ 8039h
E_FSDIRFIRST equ 803Ch
E_FSDIRNEXT equ 803Fh
E_FSNAME    equ 8042h
E_FADD      equ 8045h   ; FP1 = FP1 op FP2 (memlayout.inc); D = 0 ok
E_FSUB      equ 8048h
E_FMUL      equ 804Bh
E_FDIV      equ 804Eh
