"""Draw six original synthetic wedding proof illustrations. No third-party media."""
from PIL import Image, ImageDraw
import math,random,os
from pathlib import Path
out=Path(__file__).resolve().parent.parent/"assets"
W,H=720,500
def mix(a,b,t):return tuple(round(x*(1-t)+y*t) for x,y in zip(a,b))
def rgb(s): return tuple(bytes.fromhex(s))
palettes=[("e5bc8d","ae5354","765145","263e41","dd9867"),("dabda1","bc9e80","917963","4d615a","bd7969"),("e7bf85","bb8652","826847","435043","ce7856"),("c2d5ce","81a19b","617974","273f47","d9ac78"),("d9aaa7","af7587","875e70","554e67","e6b586"),("b6c6c9","78939e","547581","283e4c","ce9d76")]
def make(i):
 r=random.Random(i+979); sky,haze,mid,dark,light=map(rgb,palettes[i]); im=Image.new('RGB',(W,H)); d=ImageDraw.Draw(im)
 for y in range(H):d.line((0,y,W,y),fill=mix(sky,haze,(y/H)**.85))
 sun=(575 if i%2==0 else 165, 102 if i%2==0 else 160); d.ellipse((sun[0]-52,sun[1]-52,sun[0]+52,sun[1]+52),fill=mix(sky,(255,227,173),.62))
 for layer in range(3):
  baseline=260+layer*47; arr=[(x,baseline+38*math.sin(x/110+i*2+layer*2)+17*math.cos(x/73+i) ) for x in range(-10,W+10,8)]
  d.polygon(arr+[(W,H),(0,H)],mix(haze,dark,.15+layer*.16))
 def palm(x,y,length,lean,scale,col):
  tip=(x+lean,y-length); d.polygon([(x-5*scale,y),(x+6*scale,y),(tip[0]+2*scale,tip[1]),(tip[0]-2*scale,tip[1])],col)
  for side,ang in [(-1,-.4),(-1,.12),(-1,.45),(1,-.48),(1,.02),(1,.4),(1,.74)]:
   pts=[]
   for t in range(17):
    f=t/16; xx=tip[0]+side*scale*73*f; yy=tip[1]+scale*(40*f*f-47*f+f*ang*52)
    pts.append((xx,yy))
    if t>1:d.polygon([(xx,yy),(xx+side*8*scale,yy+13*scale),(xx+side*3*scale,yy+scale)],col)
   d.line(pts,fill=col,width=max(1,round(2*scale)))
 def gateway(x,y,w,h):
  body=mix(mid,light,.52); depth=mix(mid,dark,.42); d.rectangle((x,y,x+w,y+h),fill=body)
  for j in range(3): d.rectangle((x-6-j*3,y-3-j*5,x+w+6+j*3,y-j*5),fill=mix(depth,light,.25+j*.12))
  d.rectangle((x+w*.1,y+h*.1,x+w*.9,y+h),fill=mix(body,dark,.13)); gap=w*.12
  for z in range(3):
   ax=x+w*.09+z*w*.30; aw=w*.24; ay=y+h*.27; d.ellipse((ax,ay,ax+aw,ay+aw),fill=depth);d.rectangle((ax,ay+aw*.5,ax+aw,y+h),fill=depth)
   d.rectangle((ax-2,ay+aw*.45,ax+aw+2,ay+aw*.5),fill=mix(body,light,.5))
  for k in range(9):d.rectangle((x+k*w/9,y-26,x+k*w/9+w/17,y-17),fill=body)
 if i in (0,3): 
  palm(74,400,210,10,1.4,mix(mid,dark,.35));palm(641,407,238,-14,1.23,mix(mid,dark,.45));gateway(253,282,240,121)
  d.polygon([(304,405),(422,405),(524,H),(182,H)],mix(sky,mid,.44))
  for j in range(6):
   yy=413+j*j*2.6;d.line((297-(yy-414),yy,428+(yy-414),yy),fill=mix(haze,mid,.4),width=2)
 elif i==1:
  for j in range(36):
   cx=315+r.randint(-195,165); y=365+r.randint(-17,65);h=r.randint(40,152);col=mix(dark,light,r.random()*.45)
   d.line((cx+30,y,cx,y-h),fill=mid,width=2)
   for a in range(6):
    dx=math.cos(a*math.pi/3)*8;dy=math.sin(a*math.pi/3)*8;d.ellipse((cx+dx-8,y-h+dy-7,cx+dx+8,y-h+dy+7),fill=col)
   d.ellipse((cx-4,y-h-4,cx+4,y-h+4),fill=light)
  d.polygon([(225,384),(464,384),(432,472),(255,472)],fill=mix(mid,light,.35));d.ellipse((220,372,469,401),fill=light)
 elif i==2:
  d.rectangle((60,0,88,H),fill=dark);d.rectangle((631,0,668,H),fill=dark)
  for j in range(3):
   line=[(x,46+j*28+58*math.sin(x/115)**2) for x in range(50,674,4)];d.line(line,fill=dark,width=2)
   for k,(x,y) in enumerate(line[::3]):d.ellipse((x-7,y-2,x+7,y+13),fill=mix(light,sky,(k%3)*.2))
  gateway(230,327,264,116)
 elif i==4:
  for j in range(-1,5):
   x=j*164;d.rectangle((x+5,125,x+167,H),fill=mid);d.rounded_rectangle((x+19,172,x+150,H+70),radius=62,fill=mix(haze,dark,.38))
   d.arc((x+15,163,x+156,318),180,360,fill=light,width=3);d.rectangle((x,130,x+172,144),fill=light)
  d.rectangle((0,114,W,126),fill=dark)
  for j in range(20):d.ellipse((j*39,76,j*39+16,122),fill=mid)
 else:
  for j in range(8):palm(j*105+r.randint(-14,18),420+r.randint(-8,40),r.randint(110,270),r.randint(-24,22),r.uniform(.75,1.4),mix(dark,mid,r.random()*.4))
 for k in range(9000):
  x=r.randrange(W);y=r.randrange(H);c=im.getpixel((x,y));v=r.randint(-9,9);d.point((x,y),tuple(min(255,max(0,z+v)) for z in c))
 im.save(out/f"proof-{i+1}.jpg",quality=85,optimize=True,progressive=True)
for i in range(6):make(i)
