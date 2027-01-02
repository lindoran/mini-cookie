; defs.inc - registers and SCRT macros shared by the ROM, BASIC and the board tests
        cpu     1802
r0      equ     0
r1      equ     1
rsp     equ     2
rpc     equ     3
rcall   equ     4
rret    equ     5
rlnk    equ     6
r7      equ     7
r8      equ     8
r9      equ     9
ra      equ     0Ah
rb      equ     0Bh
rc      equ     0Ch
rd      equ     0Dh
re      equ     0Eh
rf      equ     0Fh
CR      equ     0Dh
LF      equ     0Ah
ESC     equ     1Bh

call    macro   target
        sep     rcall
        db      (target>>8)&0FFh, target&0FFh
        endm
rtn     macro
        sep     rret
        endm

ldp     macro   reg,addr
        ldi     (addr)>>8
        phi     reg
        ldi     (addr)&0FFh
        plo     reg
        endm

; call op with RF = addr (number library copy routines)
fop     macro   op,addr
        ldp     rf,addr
        call    op
        endm
