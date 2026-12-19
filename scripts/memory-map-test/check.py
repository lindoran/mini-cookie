"""Equation-level check of GAL #2 (memmap2.pld) together with the SD GAL (mcsd.pld).
Not a fuse-map simulation: it evaluates the equations as written in the .pld files."""
import re, itertools, sys

def load(fn):
    src = open(fn).read().split('DESCRIPTION')[0]
    comb, reg, ar = {}, {}, None
    for l in src.splitlines():
        l = l.split(';')[0].strip()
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

mem, sd = load('memmap2.pld'), load('mcsd.pld')
BANK = ['B0', 'B1', 'B2']; SDREG = ['CSR', 'SCKR', 'MOSIL']

def env(state, addr=0, n=0, mrd=1, d=0, clr=1, miso=0):
    return dict(A15=addr>>15&1, A14=addr>>14&1, A13=addr>>13&1,
                N0=n&1, N1=n>>1&1, N2=n>>2&1, MRD=mrd,
                D0=d&1, D1=d>>1&1, D2=d>>2&1, CLRn=clr, MISO=miso, **state)

def step(gal, state, **kw):
    comb, reg, ar = gal
    e = env(state, **kw)
    if ev(ar, e): return {k: 0 for k in reg}
    return {k: ev(v, e) for k, v in reg.items()}

# 1. memory decode: all 64K addresses, exactly one select, correct range
for a in range(0x10000):
    e = env({}, addr=a)
    # active-low pin: pin = NOT(rhs); asserted when pin low == rhs true
    asserted = {k: ev(r, e) for k, (pol, r) in mem[0].items() if k in ('ROMCE','XSEL','CEB','CEA')}
    want = {'ROMCE': a < 0x2000, 'XSEL': 0x2000 <= a < 0x4000,
            'CEB': 0x4000 <= a < 0x8000, 'CEA': a >= 0x8000}
    assert all(asserted[k] == int(want[k]) for k in want), hex(a)
print('decode ok: 65536 addresses, exactly one select each')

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
hdr = open('memmap2.pld').read().splitlines()[3:5]
names = [x for l in hdr for x in l.split() if x not in ('NC',)]
assert len(names) == len(set(names)); print('pin names unique')
