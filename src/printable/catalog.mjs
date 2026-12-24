// Original vector stationery concepts; no external art or competitor asset.
// Composition coordinates are 500 × 700 design units (5 × 7 in trim).
const line=(d,c,w=1)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const path=(d,c)=>`<path d="${d}" fill="${c}"/>`;
const circle=(x,y,r,c,opacity=1)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity="${opacity}"/>`;
const rect=(x,y,w,h,c,rx=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="${rx}"/>`;
const group=(x,y,s,r,children)=>`<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${children}</g>`;
const ellipse=(x,y,rx,ry,c,r=0)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}" transform="rotate(${r} ${x} ${y})"/>`;
function jasmineFlower(x,y,s,c,center){
 return group(x,y,s,0,[0,72,144,216,288].map(a=>group(0,0,1,a,ellipse(0,-7,4.5,8,c))).join('')+circle(0,0,2.4,center));
}
function leafBranch(x,y,s,r,c,light){
 let a=line('M0 0Q20 -34 3 -86',c,1.6);
 for(let i=0;i<5;i++){let yy=-14-i*13,xx=7+Math.sin(i)*5;a+=path(`M${xx} ${yy}q-23 -5 -21 -22q17 6 21 22Z`,c)+path(`M${xx} ${yy-5}q19 -9 19 -23q-17 7 -19 23Z`,light);}
 return group(x,y,s,r,a);
}
function lamp(x,y,s,c,glow){
 return group(x,y,s,0,circle(0,-17,21,glow,.13)+circle(0,-17,13,glow,.2)+path('M-13 0Q0 12 13 0L10 7H-10Z',c)+path('M0 -23Q-9 -9 0 -5Q8 -10 0 -23Z',glow)+line('M-16 0H16',c,2));
}
function flower(x,y,s,c,center){
 return group(x,y,s,0,Array.from({length:10},(_,i)=>group(0,0,1,36*i,ellipse(0,-8,4,9,c))).join('')+circle(0,0,4,center));
}
const ring=(x,y,r,c,w=1)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
function lotus(x,y,s,c,pale,leaf){
 return group(x,y,s,0,ellipse(0,18,31,7,leaf)+path('M0 12Q-26 7 -29 -14Q-6 -15 0 12Z',c)+path('M0 12Q26 7 29 -14Q6 -15 0 12Z',c)+path('M0 13Q-12 -8 0 -27Q14 -8 0 13Z',pale)+path('M0 13Q-26 -2 -20 -23Q-3 -14 0 13Z',c)+path('M0 13Q26 -2 20 -23Q3 -14 0 13Z',c));
}
function rose(x,y,s,r,c,light){
 return group(x,y,s,r,circle(0,0,24,c)+path('M-20 -6Q-7 -29 13 -17Q27 -5 8 8Q-5 23 -19 7Q-6 2 -5 -9Q6 -16 14 -6Q9 6 0 3Q-3 -1 3 -4',light)+line('M-20 -5Q-8 -20 8 -15M-18 8Q-6 20 10 12M12 -15Q29 -6 14 12',c,1.2));
}
function arch(x,y,w,h,c){
 return line(`M${x} ${y+h}V${y+55}Q${x} ${y+15} ${x+w/2} ${y}Q${x+w} ${y+15} ${x+w} ${y+55}V${y+h}`,c,1.5);
}
function border(c,offset=27){return `<rect x="${offset}" y="${offset}" width="${500-offset*2}" height="${700-offset*2}" fill="none" stroke="${c}" stroke-width="1.1"/>`;}
function paperCut(){
 const c='#b9915b',leaf='#6e8b68',white='#f1e5c8';let a=arch(42,45,416,600,c)+arch(49,53,402,584,'#7f6650');
 a+=line('M33 70Q88 138 145 112T255 111T360 112Q411 136 467 70',leaf,2);
 for(let i=0;i<17;i++){const x=39+i*26,y=73+38*Math.sin(i*Math.PI/16);a+=jasmineFlower(x,y,.83,white,c);}
 a+=leafBranch(29,662,1.7,34,leaf,'#a0ac78')+leafBranch(471,661,1.7,-34,leaf,'#a0ac78');
 a+=ring(250,624,12,c)+ring(250,624,7,c);return a;
}
function rainRoof(){
 let a=rect(-25,-25,550,188,'#d6dfd5');
 a+=path('M-20 114Q53 40 125 97Q199 36 273 89Q362 29 520 105V178H-20Z','#9caea2');
 a+=path('M-20 141Q59 78 159 127Q260 73 353 131Q440 84 520 137V198H-20Z','#748f85');
 for(let i=0;i<18;i++){const x=24+i*27;a+=line(`M${x} ${30+(i*7)%43}l-4 13`,'#f4f8ef',.8);}
 a+=path('M-20 159L250 86L520 159L475 173L250 110L25 173Z','#955841')+path('M-20 159H520V190H-20Z','#b47052');
 for(let i=-20;i<=520;i+=20)a+=line(`M${i} 157l12 26`,'#86523f',1);
 a+=line('M43 180V268M457 180V268','#80533e',5)+lamp(67,229,.9,'#ac783e','#efcf7a')+lamp(433,229,.9,'#ac783e','#efcf7a');
 a+=path('M28 650Q105 614 174 640T329 641T473 641V671H28Z','#cdd8c8')+line('M34 669H466','#766450',1);
 return a;
}
function silkBorder(){
 let a=rect(24,-25,53,750,'#d7a454')+rect(31,-25,5,750,'#8a4f35')+rect(66,-25,4,750,'#9f6b44');
 for(let i=-5;i<720;i+=31){a+=line(`M37 ${i+16}l14 -14 14 14-14 14z`,'#794b39',1)+circle(51,i+16,2,'#fff0aa');}
 a+=rect(93,24,380,5,'#d1a152')+rect(93,671,380,5,'#d1a152');
 a+=line('M112 64Q238 110 459 64','#cb9a50',1.6);
 for(let i=0;i<10;i++)a+=flower(120+i*36,70+22*Math.sin(i*Math.PI/9),.73,i%2?'#f6bd49':'#d88531','#893e33');
 a+=line('M107 615H458M107 622H458','#d4a66b',1);return a;
}
function lotusWater(){
 let a=ring(250,114,55,'#b6baa1',.8)+ring(250,114,63,'#c5c6b2',.6);
 a+=path('M-20 521Q88 481 176 531Q270 570 360 521Q448 485 520 539V720H-20Z','#c1d8c9');
 a+=path('M-20 576Q84 544 180 593Q276 628 385 574Q451 545 520 583V720H-20Z','#a7c8ba');
 for(const [y,c] of [[603,'#83b1a7'],[634,'#90b8a8'],[662,'#e1e5c8']])a+=line(`M30 ${y}Q121 ${y-13} 237 ${y}T470 ${y}`,c,1);
 a+=lotus(83,621,1.08,'#c77580','#f3d5c5','#7b9f80')+lotus(414,594,1.25,'#d18d94','#f7d9c9','#719b83')+lotus(277,665,.68,'#d49da1','#f4e0cf','#7b9f80');
 a+=leafBranch(24,170,1.13,35,'#669783','#a2c0a1')+leafBranch(477,172,1.13,-35,'#669783','#a2c0a1');return a;
}
function sandstone(){
 let a=arch(35,32,430,602,'#ac7955')+arch(44,42,412,582,'#c19b70');
 const stone='#b28a62',dark='#805538',pale='#d7b28a';
 for(const side of [44,422]){
  for(let i=0;i<7;i++)a+=rect(side-7,146+i*57,40,8,pale)+line(`M${side-4} ${153+i*57}h34`,dark,.7);
  a+=rect(side,118,26,28,stone)+rect(side,550,26,23,stone);
 }
 a+=path('M126 148H374L347 128H153Z',pale)+path('M159 128H341L319 107H181Z',stone)+path('M189 107H311L295 84H205Z',pale)+path('M218 84H282L268 62H232Z',stone)+circle(250,54,4,dark);
 a+=line('M130 156H370M148 162H352','#946547',1);
 for(let i=0;i<7;i++){a+=path(`M${91+i*53} 625h27l-13 13Z`,stone)}
 return a;
}
function moonPavilion(){
 const gold='#ceb287',blue='#718c9e';
 let a=arch(35,36,430,630,gold)+arch(44,43,412,615,'#637b98')+circle(250,117,38,'#e3cba0')+circle(267,105,36,'#132d45');
 for(const [x,y,r] of [[86,104,2],[119,84,1.3],[178,65,1.8],[338,81,2],[402,112,1.5],[459,190,1.3],[41,185,1.6]])a+=circle(x,y,r,gold,.9);
 a+=path('M-20 565Q62 509 133 570Q208 616 250 589Q335 534 520 553V720H-20Z','#1e4156');
 a+=path('M-20 612Q116 559 244 626Q370 588 520 619V720H-20Z','#285369');
 a+=line('M38 662H462','#7897a0',1)+lamp(63,617,.8,gold,'#f2d5a1')+lamp(436,617,.8,gold,'#f2d5a1');
 return a;
}
function copperPress(){
 const c='#a47558',green='#60755e';let a=border('#cbb69d',30)+border('#a47558',36);
 a+=leafBranch(49,209,1.5,21,green,'#a5b19b')+leafBranch(448,209,1.5,-21,green,'#a5b19b')+leafBranch(25,651,1.3,30,green,'#a5b19b')+leafBranch(475,650,1.3,-30,green,'#a5b19b');
 a+=line('M155 66H217M283 66H345M155 634H217M283 634H345',c,1)+ring(250,66,14,c)+ring(250,634,14,c);
 for(const [x,y] of [[250,66],[250,634]])a+=path(`M${x} ${y-8}l8 8-8 8-8-8z`,c);
 return a;
}
function coastal(){
 const deep='#174850',light='#c4ddd4',sand='#e8d8b4';
 let a=path('M-25 -25H525V142Q403 174 351 133T203 141T45 150L-20 131Z',deep);
 a+=path('M-20 116Q92 163 193 128T346 131T520 117V153Q411 197 345 153T180 153T-20 141Z',light);
 a+=circle(390,77,35,'#edc887');
 for(const x of [40,115,192])a+=line(`M${x} 85q25 -10 45 0`,'#a3c2b5',1.1);
 function palm(x,y,s,r){let d=line('M0 0Q14 -48 3 -102',deep,4);for(const [dx,dy] of [[-45,-103],[-37,-129],[0,-142],[38,-130],[51,-100]])d+=path(`M3 -102Q${dx/2} ${dy-10} ${dx} ${dy}Q${dx/2} ${dy+17} 3 -102Z`,deep);return group(x,y,s,r,d);}
 a+=palm(10,690,.78,-13)+palm(490,690,.86,16)+path('M-20 687Q104 657 193 681T356 677T520 687V720H-20Z',sand);
 return a;
}
function roseFolio(){
 const vine='#8c8567',petal='#ce8a91',pale='#f3c5bd';let a=rect(-25,-25,49,750,'#dab5aa')+border('#d9a9a3',32);
 a+=line('M34 48Q99 159 57 236T88 400T48 604',vine,1.4);
 for(const [x,y,s,r] of [[65,71,1.18,-30],[47,181,.72,15],[80,353,.76,-20],[49,603,1.12,25],[451,606,1.03,-30]])a+=rose(x,y,s,r,petal,pale);
 a+=leafBranch(49,183,1.05,-12,vine,'#a5a58c')+leafBranch(71,477,1.1,-13,vine,'#a5a58c')+leafBranch(454,646,1.25,-43,vine,'#a5a58c');
 a+=line('M105 648H435','#ad787b',1);return a;
}
function feather(x,y,s,r,c,a,b){
 return group(x,y,s,r,path('M0 1Q-25 -41 0 -90Q25 -41 0 1Z',c)+path('M0 -15Q-20 -46 0 -75Q20 -46 0 -15Z',a)+ellipse(0,-51,10,17,b)+ellipse(0,-51,5,8,'#e1c58e')+line('M0 9V-78','#b0bbb0',.75));
}
function peacock(){
 let a=arcBand();
 function arcBand(){let b='';for(let i=0;i<9;i++)b+=feather(250+Math.sin((i-4)*.28)*95,147+Math.abs(i-4)*4,1.07,(i-4)*15,'#486b63','#759683','#193d5a');return b;}
 a+=border('#9bb2a0',28)+border('#d7c59b',34);
 a+=feather(55,655,.86,37,'#486b63','#759683','#193d5a')+feather(445,655,.86,-37,'#486b63','#759683','#193d5a');
 a+=ring(250,641,13,'#a3b7a7')+ring(250,641,7,'#dfc99e');return a;
}
const layout=(x,w,titleY,namesY,ampY,secondY,dateY,venueY,noteY,photo)=>({x,w,titleY,namesY,ampY,secondY,dateY,venueY,noteY,photo});
export const DESIGNS=Object.freeze([
 {id:'jasmine-garland',name:'Jasmine Garland',story:'A fragrant arch of ivory buds after dusk.',bg:'#39252d',ink:'#fff0d9',accent:'#d8b17b',art:paperCut,layout:layout(250,384,174,337,380,431,487,530,586,[207,194,86,75]),font:'display'},
 {id:'rain-and-roof',name:'Rain & Roof',story:'A tiled veranda, rain and lamps welcoming a family gathering.',bg:'#f0e6d6',ink:'#394b43',accent:'#976044',art:rainRoof,layout:layout(250,374,247,382,425,468,513,548,597,[217,270,66,56]),font:'display'},
 {id:'silk-border',name:'Silk Border',story:'A woven border and marigold garland like a treasured invitation fold.',bg:'#552c43',ink:'#fff0d6',accent:'#e7b864',art:silkBorder,layout:{...layout(110,345,146,310,357,408,472,514,566,[350,158,88,92]),anchor:'start'},font:'display'},
 {id:'lotus-water',name:'Lotus Water',story:'Water lilies and soft rings on a quiet ceremonial morning.',bg:'#f1efde',ink:'#2e5350',accent:'#a45667',art:lotusWater,layout:{...layout(250,372,186,315,357,404,438,483,515,[214,204,72,64]),namesStyle:'duet'},font:'display'},
 {id:'sandstone-arch',name:'Sandstone Arch',story:'An imagined carved gateway in warm, weathered stone.',bg:'#f6e7ce',ink:'#513c2a',accent:'#8f5c3d',art:sandstone,layout:layout(250,320,190,342,382,429,483,520,567,[213,211,74,65]),font:'display'},
 {id:'moon-pavilion',name:'Moon Pavilion',story:'A moon rising over an evening pavilion.',bg:'#132d45',ink:'#f8ecda',accent:'#ddbd82',art:moonPavilion,layout:layout(250,378,192,337,379,430,482,518,555,[212,210,76,60]),font:'display'},
 {id:'copper-press',name:'Copper Press',story:'A restrained, letterpress-inspired floral keepsake.',bg:'#f7f1e5',ink:'#34483b',accent:'#985d42',art:copperPress,layout:{...layout(250,354,134,309,356,415,451,496,559,[200,164,100,92]),namesStyle:'paired'},font:'serif'},
 {id:'coastal-palm',name:'Coastal Palm',story:'Salt air and a palm-lined shore, with sunlight in the distance.',bg:'#f3ead7',ink:'#20494c',accent:'#975c3f',art:coastal,layout:{...layout(58,382,216,365,403,449,505,540,590,[344,238,96,78]),anchor:'start',nameWidth:282},font:'display'},
 {id:'rose-folio',name:'Rose Folio',story:'A rose-strewn folio, arranged like a handwritten love letter.',bg:'#f5e0db',ink:'#583d48',accent:'#985e68',art:roseFolio,layout:{...layout(120,313,116,278,328,381,449,494,552,[344,144,95,84]),anchor:'start'},font:'serif'},
 {id:'peacock-quill',name:'Peacock Quill',story:'An abstract feather fan in deep jade and ink.',bg:'#e4eadb',ink:'#274b4c',accent:'#635746',art:peacock,layout:{...layout(250,376,198,340,382,430,481,519,575,[212,218,76,63]),namesStyle:'staggered'},font:'display'}
].map(Object.freeze));
export const designById=id=>DESIGNS.find(d=>d.id===id)||null;
