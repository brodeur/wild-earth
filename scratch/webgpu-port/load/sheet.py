import sys,glob
from PIL import Image, ImageStat, ImageDraw
d=sys.argv[1]; pick=[int(x) for x in sys.argv[3:]]
fs=sorted(glob.glob(d+'/s_*.jpg'))
for f in fs:
    im=Image.open(f).convert('L'); print(f.split('/')[-1], round(ImageStat.Stat(im).mean[0],1))
sel=[fs[i] for i in pick if i<len(fs)]
W=480; ims=[Image.open(f).convert('RGB') for f in sel]; h=int(W*ims[0].height/ims[0].width)
cols=3; rows=(len(ims)+cols-1)//cols; S=Image.new('RGB',(W*cols,h*rows))
for i,im in enumerate(ims):
    t=im.resize((W,h)); ImageDraw.Draw(t).text((6,6),sel[i].split('/')[-1],fill=(255,255,0)); S.paste(t,((i%cols)*W,(i//cols)*h))
S.save(sys.argv[2],quality=80)
