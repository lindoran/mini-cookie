"""Equation-level check of GAL #2 together with the SD GAL (mcsd.pld).
Checks memmap2-14k.pld (the current map: ROM 0000-37FF, /XSEL 3800-3FFF) and memmap2.pld (the original 8K-ROM
map, kept as a regression) against the address ranges they are supposed to decode.
Not a fuse-map simulation: it evaluates the equations as written in the .pld files.
(The .jed files were separately confirmed to be byte-identical to a fresh GALasm 2.1 assembly of the .pld files.)
Run from anywhere: python3 check.py"""
import re, itertools, sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
GAL = os.path.join(HERE, '..', '..', 'GAL')

def load(fn):
    src = open(fn).read().split('DESCRIPTION')[0]
    comb, reg, ar = {}, {}, None
    lines = []
    for l in src.splitlines():
        l = l.split(';')[0].strip()
        if l.startswith('+') and lines: lines[-1] += ' ' + l      # an equation continued on the next line
        else: lines.append(l)
    for l in lines:
        if '=' not in l: continue
        lhs, rhs = [s.strip() for s in l.split('=', 1)]
        if lhs == 'AR': ar = rhs
        elif lhs.endswith('.R'): reg[lhs[:-2]] = rhs
        elif lhs.startswith('/'): comb[lhs[1:]] = ('low', rhs)
        else: comb[lhs] = ('high', rhs)
    return comb, reg, ar

def ev(expr, env):
    t = re.sub(r'/(\w+)', r'(not \1)', expr).replace('*', ' and ').replace('+', ' or ')
    return int(bool(eval(t, {}, env)))

MAPS = {   # file -> (ROM top, XSEL top): ROM is 0000..romtop-1, /XSEL is romtop..xseltop-1
    'memmap2-14k.pld': (0x3800, 0x4000),
    'memmap2.pld': (0x2000, 0x4000),
}
sd = load(os.path.join(GAL, 'bit-bang sd', 'mcsd.pld'))
mem = None      # set per map below
BANK = ['B0', 'B1', 'B2']; SDREG = ['CSR', 'SCKR', 'MOSIL']

def env(state, addr=0, n=0, mrd=1, d=0, clr=1, miso=0):
    return dict(A15=addr>>15&1, A14=addr>>14&1, A13=addr>>13&1, A12=addr>>12&1, A11=addr>>11&1,
                N0=n&1, N1=n>>1&1, N2=n>>2&1, MRD=mrd,
                D0=d&1, D1=d>>1&1, D2=d>>2&1, CLRn=clr, MISO=miso, **state)

def step(gal, state, **kw):
    comb, reg, ar = gal
    e = env(state, **kw)
    if ev(ar, e): return {k: 0 for k in reg}
    return {k: ev(v, e) for k, v in reg.items()}

# 1. memory decode: all 64K addresses, exactly one select, correct range (for each map file)
for fn, (romtop, xseltop) in MAPS.items():
    gal = load(os.path.join(GAL, 'memory-map', fn))
    for a in range(0x10000):
        e = env({}, addr=a)
        # active-low pin: pin = NOT(rhs); asserted when pin low == rhs true
        asserted = {k: ev(r, e) for k, (pol, r) in gal[0].items() if k in ('ROMCE','XSEL','CEB','CEA')}
        want = {'ROMCE': a < romtop, 'XSEL': romtop <= a < xseltop,
                'CEB': 0x4000 <= a < 0x8000, 'CEA': a >= 0x8000}
        assert all(asserted[k] == int(want[k]) for k in want), (fn, hex(a))
        assert sum(asserted.values()) == 1, (fn, hex(a))
    print(f'decode ok {fn}: 65536 addresses, exactly one select each; ROM 0000-{romtop-1:04X}, /XSEL {romtop:04X}-{xseltop-1:04X}')
    if fn == 'memmap2-14k.pld':
        # the reset fetch and the boundary bytes, spelled out
        for a, k in ((0x0000, 'ROMCE'), (0x37FF, 'ROMCE'), (0x3800, 'XSEL'), (0x3FFF, 'XSEL'), (0x4000, 'CEB'), (0x7FFF, 'CEB'), (0x8000, 'CEA'), (0xFFFF, 'CEA')):
            assert ev(gal[0][k][1], env({}, addr=a)) == 1, (k, hex(a))
        print('edges ok: 0000/37FF ROM, 3800/3FFF /XSEL, 4000/7FFF chip B, 8000/FFFF chip A')
    mem = gal

# 2. no overlap between the SD port (7) and the bank port (5): every N, MRD, data value
init_bank = dict(B0=1, B1=0, B2=1); init_sd = dict(CSR=1, SCKR=0, MOSIL=1)
for n, mrd, d in itertools.product(range(8), (0, 1), range(8)):
    nb = step(mem, init_bank, n=n, mrd=mrd, d=d)
    ns = step(sd, init_sd, n=n, mrd=mrd, d=d)
    bank_loads = (n == 5 and mrd == 0)
    sd_loads = (n == 7 and mrd == 0)
    exp_b = {'B0': d & 1, 'B1': d >> 1 & 1, 'B2': d >> 2 & 1} if bank_loads else init_bank
    exp_s = {'CSR': d & 1, 'SCKR': d >> 1 & 1, 'MOSIL': 1 - (d >> 2 & 1)} if sd_loads else init_sd
    assert nb == exp_b, ('bank', n, mrd, d, nb)
    assert ns == exp_s, ('sd', n, mrd, d, ns)
    assert not (bank_loads and sd_loads)
print('ports ok: OUT 5 loads only the bank register, OUT 7 only the SD register,')
print('          INP (MRD high) and every other N code (incl. N=0 fetches) change neither')

# 3. reset clears both
for gal, names in ((mem, BANK), (sd, SDREG)):
    s = step(gal, {k: 1 for k in names}, clr=0)
    assert all(v == 0 for v in s.values())
print('reset ok (async clear on /CLRn for both; SD outputs invert, as in its doc)')

# 4. pin sanity: no pin name used twice within GAL2 beyond NC
for fn in MAPS:
    hdr = open(os.path.join(GAL, 'memory-map', fn)).read().splitlines()[3:5]
    names = [x for l in hdr for x in l.split() if x not in ('NC',)]
    assert len(names) == len(set(names)); print('pin names unique:', fn)
