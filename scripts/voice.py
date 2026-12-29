"""Turns clean text-to-speech takes into the Evil Bot voice, worse each turn.
Usage: uv run --no-project --with numpy python scripts/voice.py <folder of raw_*.wav>
The takes are a stock preset voice, not an imitation of anyone."""
import numpy as np, wave, sys, json, subprocess, os
SR=44100; rng=np.random.default_rng(7)
def rd(f):
    w=wave.open(f); return np.frombuffer(w.readframes(w.getnframes()),np.int16)/32768.
def wr(f,x):
    x=np.clip(x,-1,1); w=wave.open(f,'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype(np.int16).tobytes()); w.close()
def trim(x):
    e=np.abs(x)>.01; i=np.flatnonzero(e); return x[max(0,i[0]-800):i[-1]+4000]
def eq(x,lo,hi):
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR)
    return np.fft.irfft(X/np.sqrt((1+(lo/np.maximum(f,1))**4)*(1+(f/hi)**6)),len(x))
def varispeed(x,semi,wow=0,flut=0):
    r=2**(semi/12); n=int(len(x)/r); t=np.arange(n)/SR
    rate=r*(1+wow*np.sin(2*np.pi*.7*t+1)+wow*.6*np.sin(2*np.pi*1.9*t)+flut*np.sin(2*np.pi*11*t))
    return np.interp(np.cumsum(rate),np.arange(len(x)),x,right=0)
def whisper(x,N=1024,H=256):
    w=np.hanning(N); y=np.zeros(len(x)+N)
    for i in range(0,len(x)-N,H):
        S=np.abs(np.fft.rfft(x[i:i+N]*w)); S=np.convolve(S,np.ones(7)/7,'same')
        y[i:i+N]+=np.fft.irfft(S*np.exp(2j*np.pi*rng.random(len(S))))*w
    return y[:len(x)]*.9
def conv(x,ir):
    n=len(x)+len(ir); return np.fft.irfft(np.fft.rfft(x,n)*np.fft.rfft(ir,n),n)
def room(sec):
    n=int(sec*SR); ir=eq(rng.standard_normal(n)*np.exp(-6*np.arange(n)/n),150,3500); return ir/np.sqrt((ir**2).sum())
def add(a,b,at=0):
    n=max(len(a),at+len(b)); y=np.zeros(n); y[:len(a)]+=a; y[at:at+len(b)]+=b; return y
def lvl(x,p=.9): return x*p/max(1e-9,np.abs(x).max())
def evil(x,s,tail=None):
    """s: 0 = nearly normal, 1 = worst"""
    x=lvl(trim(x)); semi=-1.5-5*s
    y=varispeed(x,semi,.002+.022*s,.001+.005*s)
    y=add(y,(.15+.22*s)*whisper(varispeed(x,semi+.4)),int(SR*(.03+.09*s)))
    if s>.3: y=add(y,.75*s*eq(varispeed(x,semi-5,.012*s),40,900)[:int(len(y)*1.35)])
    y=np.tanh(y*(1.2+4.5*s**1.5))
    if s>.3:                                   # tape dropouts
        for _ in range(int(5*s)):
            a=rng.integers(0,max(1,len(y)-4000)); k=rng.integers(1200,3600); y[a:a+k]*=.15
    y=eq(y,70,7500-4300*s)
    wet=conv(y,room(.6+1.3*s)); out=add(y,wet*(.10+.18*s))
    pre=int(SR*(.12+.5*s)); out=np.concatenate([np.zeros(pre),out])
    rev=conv(y[::-1],room(.5+1.8*s))[::-1]      # swell that arrives before the voice
    off=pre-(len(rev)-len(y)); rev=rev if off>=0 else rev[-off:]
    out=add(out,rev*(.08+.24*s),max(0,off))
    out=lvl(out,.85)+eq(rng.standard_normal(len(out)),400,6000)*(.004+.012*s)
    f=int(.06*SR); out[:f]*=np.linspace(0,1,f); out[-f*4:]*=np.linspace(1,0,f*4)
    end=pre+len(varispeed(x,semi))
    return lvl(out,.89), end/SR

RAW,OUT=sys.argv[1],os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','src','voice')
os.makedirs(OUT,exist_ok=True); cues={}
def squeeze(x,gap=.3):
    """trim the ends and shorten long pauses"""
    x=trim(x); n=441; q=np.array([np.abs(x[i:i+n]).max()<.012 for i in range(0,len(x),n)]); keep=[]; run=0
    for i,s in enumerate(q):
        run=run+1 if s else 0
        if run<=gap*100: keep.append(x[i*n:(i+1)*n])
    return np.concatenate(keep)
def tempo(x,r):
    if r==1: return x
    p=subprocess.run(['ffmpeg','-v','error','-f','f64le','-ar',str(SR),'-ac','1','-i','-','-af',f'atempo={r}','-f','f64le','-'],input=x.astype('<f8').tobytes(),capture_output=True,check=True)
    return np.frombuffer(p.stdout,'<f8')
def save(id,x,end):
    f=os.path.join(OUT,id+'.mp3'); wr(f+'.wav',x)
    subprocess.run(['ffmpeg','-v','error','-y','-i',f+'.wav','-c:a','libmp3lame','-b:a','80k',f],check=True); os.remove(f+'.wav')
    cues[id]=round(end,2)
raw=lambda n: rd(f'{RAW}/raw_{n}.wav')
def line(id,x,s,r): save(id,*evil(tempo(squeeze(x),r),s))

hi=lvl(squeeze(raw('friendly'),.2),.6); save('hi',hi,len(hi)/SR)
nice=lvl(squeeze(raw('nice'),.2),.6); save('nice',nice,len(nice)/SR)
# "Great move!" jams, slows and dies like a chewed tape
q=[i for i in range(int(.4*SR),int(1.6*SR),441) if np.abs(nice[i:i+2205]).max()<.03]; one=nice[:q[0]] if q else nice[:int(.8*SR)]
jam=np.concatenate([varispeed(one,-p,.004*p) for p in (0,.6,2.2)]+[varispeed(one,-6,.05)[:int(.55*SR)]]); save('stuck',jam,len(jam)/SR)

for id,s,r in [('where',.2,1),('want',.12,1.05),('pawns',.38,1.45),('hear',.48,1),('missing',.55,1.55),('touch',.65,1.15),
               ('bishops',.72,1.55),('choose',.8,1.65),('everyone',1,1),('no',.45,1),('check',.5,1.3),('corner',.5,1.6)]:
    line(id,raw({'want':'move','hear':'rookline'}.get(id,id)),s,r)
a=raw('asks'); quiet=np.array([np.abs(a[i:i+441]).max()<.012 for i in range(0,len(a),441)]); parts=[]; start=None; run=0
for i,z in enumerate(quiet):
    if not z: start=i if start is None else start; run=0
    elif start is not None:
        run+=1
        if run>80: parts.append(a[start*441:(i-60)*441]); start=None
if start is not None: parts.append(a[start*441:])
assert len(parts)==5,len(parts)
for n,x in zip(('horse','pawn','bishop','rook','queen'),parts): line('ask-'+n,x,.28,1.15)
r=raw('rook')
for i in range(7):
    x,e=evil(r,.3+.09*i); save(f'rook-{i+1}',x[int(SR*(.1+.5*(.3+.09*i))):],e-.1-.5*(.3+.09*i))
x,e=evil(varispeed(lvl(trim(r)),-4),1); save('rook-big',x,e)
json.dump(cues,open(os.path.join(OUT,'cues.json'),'w'),indent=1)
print(cues)
