/* Dragon Art: original vector dragons for Dragon Focus.
   ACTIONS: opt.action = 'idle' | 'eat' | 'sleep' | 'fire' | 'fly'   (DragonArt.ACTIONS)
     eat   : cúi xuống ăn, nhai, thức ăn bị ăn dần (opt.food = màu thức ăn, mặc định đỏ)
     sleep : nằm bẹp xuống đất, đầu gục, thở chậm, zzz + bong bóng mũi
     fire  : hít vào ngửa đầu, phun luồng thở theo hệ (opt.breath='fire' để ép mọi rồng phun lửa)
     fly   : bay lên, vỗ cánh nhanh, co chân, bóng đất co giãn, vệt gió (rồng không cánh được mọc cánh phụ)
   11 species x 10 body plans (Western / Eastern / serpent / wyvern / hydra...) x 3 growth stages x rarity aura.
   DragonArt.svg(species, stage, {rar, id}) -> full <svg>;  DragonArt.g(...) -> <g> with the ground-centre at (0,0), ~200 units wide. */
(function(root){
'use strict';
let UID=0;const r1=n=>Math.round(n*10)/10;
/* animation helpers (SMIL: self-contained, works inside any inline <svg>, no CSS needed) */
let CUR={on:true,am:1,wa:1,ws:1,br:1,mood:'neutral',hd:0,act:'idle',warp:null,map:(x,y)=>[x,y],hact:null,heads:null,sq:null};
const an=(t,v,dur,b)=>{if(!CUR.on)return '';const n=v.split(';').length,ks=Array.from({length:n},(_,i)=>(i/(n-1)).toFixed(3)).join(';'),sp=Array(n-1).fill('.45 0 .55 1').join(';');return `<animateTransform attributeName="transform" type="${t}" values="${v}" keyTimes="${ks}" calcMode="spline" keySplines="${sp}" dur="${r1(dur)}s" begin="${r1(b||0)}s" repeatCount="indefinite" additive="sum"/>`};
const am=(a,v,dur,b)=>CUR.on?`<animate attributeName="${a}" values="${v}" dur="${r1(dur)}s" begin="${r1(b||0)}s" repeatCount="indefinite"/>`:'';
/* keyframed versions (explicit keyTimes) used by the action animations */
const ACT={idle:{},eat:{mood:'happy',am:1,hd:34},sleep:{mood:'sleepy',am:.25,hd:22},fire:{mood:'neutral',am:1,hd:-6},fly:{mood:'happy',am:1.2,hd:-8}};
const ET=3.8,FT=3.6,ETK=[0,.14,.22,.3,.38,.46,.54,.68,.86,1],FTK=[0,.2,.3,.36,.7,.82,1];
const anT=(t,v,k,dur,b)=>CUR.on?`<animateTransform attributeName="transform" type="${t}" values="${v.join(';')}" keyTimes="${k.join(';')}" calcMode="spline" keySplines="${Array(v.length-1).fill('.4 0 .6 1').join(';')}" dur="${r1(dur)}s" begin="${r1(b||0)}s" repeatCount="indefinite" additive="sum"/>`:'';
const amT=(a,v,k,dur,b)=>CUR.on?`<animate attributeName="${a}" values="${v.join(';')}" keyTimes="${k.join(';')}" dur="${r1(dur)}s" begin="${r1(b||0)}s" repeatCount="indefinite"/>`:'';
const sst=t=>t*t*(3-2*t),cl=t=>Math.max(0,Math.min(1,t));
const SN={west:14,fish:11,amph:12,east:13,fey:8,wyrm:17,drake:13,arctic:14,lind:14};
const WINGED={western:1,wyvern:1,amph:1,fey:1};
const ST=[{sc:.62,hs:1.45,ws:.5,rn:.4,ey:1.25},{sc:.82,hs:1.2,ws:.8,rn:.7,ey:1.1},{sc:1,hs:1,ws:1,rn:1,ey:1}];
const SP={
 fire:  {n:'Lửa',   plan:'wyvern', head:'west',  ridge:'flame',deco:'fire',  east:0,tag:'Wyvern · Tây',  trait:'Hai chân, cánh dơi lớn, ngọn lửa ở đuôi và đỉnh đầu',pal:{m:'#F28B6B',d:'#D9694A',b:'#FFE3B8',a:'#FFC857',a2:'#FF8A3D',o:'#5a2f2a',e:'#3a2220',g:'#FFB347',w:'#F9B38F'}},
 water: {n:'Nước',  plan:'sea',    head:'fish',  ridge:'fin',  deco:'water', east:0,tag:'Sea Dragon',    trait:'Thân rắn cuộn, vây thay cánh, bong bóng nước',pal:{m:'#6FB7E0',d:'#4A93C4',b:'#DDF3FA',a:'#A5E3F0',a2:'#FFFFFF',o:'#28506b',e:'#1f3550',g:'#8FDDF5',w:'#B5E6F5'}},
 leaf:  {n:'Lá',    plan:'amph',   head:'amph',  ridge:'leaf', deco:'leaf',  east:0,tag:'Amphithere',    trait:'Rắn có cánh lông vũ, mầm cây trên đầu, lá dọc lưng',pal:{m:'#8FC98A',d:'#6BAA6E',b:'#F2F0C8',a:'#4F9D5F',a2:'#C6E58E',o:'#2f5a3a',e:'#263b2a',g:'#C6E58E',w:'#C6E58E'}},
 storm: {n:'Sấm',   plan:'lung',   head:'east',  ridge:'bolt', deco:'storm', east:1,tag:'Lung · Đông',   trait:'Rồng Đông phương bay trên mây, sấm sét, ngọc, râu dài',pal:{m:'#8E8BE0',d:'#6B67C4',b:'#E6E3FA',a:'#FFE066',a2:'#FFFFFF',o:'#3a3870',e:'#262552',g:'#C9C6FF',w:'#B9B6F2'}},
 light: {n:'Quang', plan:'fey',    head:'fey',   ridge:'star', deco:'light', east:0,tag:'Feydragon',     trait:'Cánh bướm trong suốt, vầng hào quang, bụi sáng',pal:{m:'#FFE49A',d:'#F3C969',b:'#FFF8E1',a:'#FFB3D9',a2:'#FFFFFF',o:'#8a6a2a',e:'#5a3f16',g:'#FFF3B0',w:'#FFD6EC'}},
 shadow:{n:'Bóng',  plan:'wyrm',   head:'wyrm',  ridge:'tri',  deco:'shadow',east:0,tag:'Wyrm',          trait:'Thân giun không chân, mắt phát sáng, khói tím',pal:{m:'#6F5F94',d:'#50427A',b:'#A99BCF',a:'#B38CFF',a2:'#E56BFF',o:'#241b3d',e:'#FFE66B',g:'#B38CFF',w:'#8a79b8',glowEye:1}},
 earth: {n:'Đất',   plan:'drake',  head:'drake', ridge:'rock', deco:'earth', east:0,tag:'Drake',         trait:'Bốn chân vạm vỡ, không cánh, giáp đá và rêu',pal:{m:'#C9A27C',d:'#A6805B',b:'#EBD9BE',a:'#8B7D6B',a2:'#7DB070',o:'#5a4331',e:'#3a2a1c',g:'#E0C8A0',w:'#B89570'}},
 ice:   {n:'Băng',  plan:'western',head:'arctic',ridge:'crys', deco:'ice',   east:0,tag:'Arctic Dragon', trait:'Rồng Tây phương, tinh thể băng, bông tuyết',pal:{m:'#B7E3F5',d:'#8CC6E3',b:'#F2FBFF',a:'#7FD3F2',a2:'#FFFFFF',o:'#35708f',e:'#1e3b52',g:'#DFF6FF',w:'#D5F0FA'}},
 corn:  {n:'Bắp',   plan:'lind',   head:'lind',  ridge:'husk', deco:'corn',  east:0,tag:'Lindwurm',      trait:'Hai chân trước, thân dài, lá bắp và bắp ở đuôi',pal:{m:'#F2D45C',d:'#E0B43A',b:'#FFF4C4',a:'#8FC46A',a2:'#6FA84F',o:'#7a5a14',e:'#4a3508',g:'#FFE98A',w:'#F2D45C'}},
 rice:  {n:'Gạo',   plan:'lung',   head:'east',  ridge:'leaf', deco:'rice',  east:1,tag:'Lung · Đông (Lúa)',trait:'Rồng Đông phương ngọc bích, bông lúa, râu vàng',pal:{m:'#BFE3A8',d:'#8FC47F',b:'#FFF8E0',a:'#E8C45A',a2:'#6FA84F',o:'#3f6a2f',e:'#2a3f20',g:'#F5E7A0',w:'#E8C45A'}},
 omni:  {n:'Ăn tạp',plan:'hydra',  head:'west',  ridge:'tri',  deco:'omni',  east:0,tag:'Hydra',         trait:'Ba đầu ba màu, đủ mọi hệ, ăn gì cũng được',pal:{m:'#D8B4E8',d:'#B98ACF',b:'#F6E8FB',a:'#FFC857',a2:'#6FB7E0',o:'#4a2f63',e:'#2f1f40',g:'#F6C6FF',w:'#E8C9F5'}}
};
const HEADPAL={f:{m:'#F28B6B',d:'#D9694A',b:'#FFE3B8',a:'#FFC857',o:'#5a2f2a'},w:{m:'#6FB7E0',d:'#4A93C4',b:'#DDF3FA',a:'#A5E3F0',o:'#28506b'},l:{m:'#8FC98A',d:'#6BAA6E',b:'#F2F0C8',a:'#4F9D5F',o:'#2f5a3a'}};

/* ---------- geometry helpers ---------- */
function spline(p,seg=10){const o=[];for(let i=0;i<p.length-1;i++){const a=p[Math.max(0,i-1)],b=p[i],c=p[i+1],d=p[Math.min(p.length-1,i+2)];
 for(let t=0;t<seg;t++){const u=t/seg,u2=u*u,u3=u2*u,f=(k)=>.5*(2*b[k]+(-a[k]+c[k])*u+(2*a[k]-5*b[k]+4*c[k]-d[k])*u2+(-a[k]+3*b[k]-3*c[k]+d[k])*u3);o.push([f(0),f(1)])}}o.push(p[p.length-1]);return o}
function tube(pts,rs){if(CUR.warp)pts=pts.map(p=>CUR.warp(p[0],p[1]));const S=spline(pts),N=S.length;
 const R=S.map((_,i)=>{const t=i/(N-1)*(rs.length-1),k=Math.min(rs.length-2,Math.floor(t)),u=t-k,s=u*u*(3-2*u);return rs[k]+(rs[k+1]-rs[k])*s});
 const nr=S.map((p,i)=>{const a=S[Math.max(0,i-1)],b=S[Math.min(N-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1;return[-dy/l,dx/l]});
 return{S,R,nr,N}}
const pp=(a)=>a.map(p=>r1(p[0])+','+r1(p[1])).join(' ');
function off(T,k,bs){return T.S.map((p,i)=>[p[0]+T.nr[i][0]*T.R[i]*k*bs,p[1]+T.nr[i][1]*T.R[i]*k*bs])}
function tubeSvg(T,P,o){const L=off(T,1,1),Rr=off(T,1,-1).reverse(),poly=pp([...L,...Rr]),a=T.S[0],b=T.S[T.N-1],ra=T.R[0],rb=T.R[T.N-1];
 const shapes=`<polygon points="${poly}"/><circle cx="${r1(a[0])}" cy="${r1(a[1])}" r="${r1(ra)}"/><circle cx="${r1(b[0])}" cy="${r1(b[1])}" r="${r1(rb)}"/>`;
 let s=`<g fill="${P.o}" stroke="${P.o}" stroke-width="${o.ow*2}" stroke-linejoin="round">${shapes}</g><g fill="${o.col||P.m}">${shapes}</g>`;
 const bs=o.bs||1;
 if(o.belly!==false){const A=off(T,.25,bs),B=off(T,.92,bs).reverse();s+=`<polygon points="${pp([...A,...B])}" fill="${P.b}"/>`;
  for(let i=6;i<T.N-4;i+=4){const x=off(T,.25,bs)[i],y=off(T,.92,bs)[i];s+=`<line x1="${r1(x[0])}" y1="${r1(x[1])}" x2="${r1(y[0])}" y2="${r1(y[1])}" stroke="${P.d}" stroke-opacity=".35" stroke-width="1.5" stroke-linecap="round"/>`}}
 const H=off(T,.55,-bs);s+=`<polyline points="${pp(H.filter((_,i)=>i>3&&i<T.N-4))}" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
 return s}
const SH={tri:'M-5,0L0,-11L5,0Z',flame:'M-5,0C-7,-6 -2,-8 -2,-14C3,-9 7,-6 5,0Z',leaf:'M0,0C-8,-4 -6,-14 0,-17C6,-14 8,-4 0,0Z',crys:'M-4,0L-5,-8L0,-17L5,-8L4,0Z',rock:'M-6,0L-5,-7L-1,-10L5,-7L6,0Z',fin:'M-6,0Q-9,-10 0,-15Q9,-10 6,0Z',bolt:'M-4,0L3,-5L-1,-6L5,-14L-4,-8L0,-7Z',husk:'M-3,0Q-9,-8 0,-17Q9,-8 3,0Z',star:'M0,-14L2.5,-5L8,-4L3,0L4,6L0,2L-4,6L-3,0L-8,-4L-2.5,-5Z'};
function ridge(T,P,kind,from,to,every,size,bs,col){let s='';const O=off(T,1,-(bs||1));
 for(let i=Math.floor(from*T.N);i<Math.floor(to*T.N);i+=every){const p=O[i],n=T.nr[i],ox=-n[0]*(bs||1),oy=-n[1]*(bs||1),ang=Math.atan2(oy,ox)*180/Math.PI+90,k=size*(.6+.4*Math.sin(Math.PI*(i/T.N)));
  s+=`<path d="${SH[kind]}" transform="translate(${r1(p[0])} ${r1(p[1])}) rotate(${r1(ang)}) scale(${r1(k)})" fill="${col||P.a}" stroke="${P.o}" stroke-width="${r1(1.6/k)}" stroke-linejoin="round"/>`}
 return s}
const pair=(shapes,col,P,ow)=>`<g fill="${P.o}" stroke="${P.o}" stroke-width="${ow*2}" stroke-linejoin="round">${shapes}</g><g fill="${col}">${shapes}</g>`;
function leg(x,y,len,w,P,col,ow){const s0=leg0(x,y,len,w,P,col,ow);
 return CUR.act==='fly'?`<g transform="rotate(58 ${x} ${y})">${an('rotate',`0 ${x} ${y};-9 ${x} ${y};0 ${x} ${y}`,1.3)}${s0}</g>`:s0}
function leg0(x,y,len,w,P,col,ow){const sh=`<rect x="${x-w/2}" y="${y}" width="${w}" height="${len}" rx="${w/2.4}"/><ellipse cx="${x+w*.25}" cy="${y+len}" rx="${w*.8}" ry="${w*.42}"/>`;
 return pair(sh,col||P.m,P,ow)+`<g fill="${P.b}" stroke="${P.o}" stroke-width="1"><circle cx="${x-w*.35}" cy="${y+len+w*.3}" r="${w*.17}"/><circle cx="${x+w*.2}" cy="${y+len+w*.38}" r="${w*.17}"/><circle cx="${x+w*.72}" cy="${y+len+w*.3}" r="${w*.17}"/></g>`}
function batWing(x,y,s,P,col,ow){const d='M0,0L-14,-40L-62,-74Q-50,-44 -64,-32Q-44,-34 -44,-14Q-28,-20 -18,-2Z';
 return `<g transform="translate(${x} ${y}) scale(${r1(s)})">${an('rotate',`0;${r1(-12*CUR.wa)};${r1(3*CUR.wa)};0`,1.6/CUR.ws)}<path d="${d}" fill="${P.o}" stroke="${P.o}" stroke-width="${ow*2/s}" stroke-linejoin="round"/><path d="${d}" fill="${col}"/><g stroke="${P.o}" stroke-width="2" stroke-linecap="round" fill="none"><path d="M-14,-40L-64,-32M-14,-40L-44,-14M-14,-40L-18,-2"/></g></g>`}
function featherWing(x,y,s,P,ow){let o='';const cols=[P.a,P.a2,P.a,P.a2,P.a];for(let i=0;i<5;i++){const a=-105+i*21,l=46+Math.sin(i*1.2)*12;
  const sh=`<ellipse cx="0" cy="${-l/2}" rx="9" ry="${l/2}" transform="rotate(${a})"/>`;o+=pair(sh,cols[i],P,ow/ s)}
 return `<g transform="translate(${x} ${y}) scale(${r1(s)})">${an('rotate',`0;${r1(-9*CUR.wa)};${r1(2*CUR.wa)};0`,1.8/CUR.ws)}${o}</g>`}
function butterflyWing(x,y,s,P,id,ow,far){const t=far?.55:.9;
 const up=`<ellipse cx="-30" cy="-26" rx="40" ry="22" transform="rotate(-38 -30 -26)"/>`,lo=`<ellipse cx="-20" cy="-2" rx="26" ry="15" transform="rotate(-8 -20 -2)"/>`;
 return `<g transform="translate(${x} ${y}) scale(${r1(s)})" opacity="${far?.7:1}">${an('rotate',`0;${r1(-9*CUR.wa)};${r1(2*CUR.wa)};0`,1.3/CUR.ws,far?.15:0)}<g fill="${P.o}" stroke="${P.o}" stroke-width="${ow*1.6/s}" stroke-linejoin="round" opacity=".9">${up}${lo}</g><g fill="url(#${id}w)" opacity="${t+.1}">${up}${lo}</g><g fill="#fff" opacity=".7"><circle cx="-38" cy="-32" r="5"/><circle cx="-24" cy="-18" r="3"/><circle cx="-28" cy="-2" r="4"/></g></g>`}
function eye(x,y,r,P,glow,ly){return `<circle cx="${x}" cy="${y}" r="${r+1.2}" fill="${P.o}"/><circle cx="${x}" cy="${y}" r="${r}" fill="${glow?P.e:'#fff'}"/>`+(glow?`<ellipse cx="${x+r*.1}" cy="${y}" rx="${r*.3}" ry="${r*.8}" fill="#2a1a40"/>`:`<circle cx="${x+r*.18}" cy="${y+r*.12+(ly||0)}" r="${r*.62}" fill="${P.e}"/>`)+`<circle cx="${x+r*.5}" cy="${y-r*.32}" r="${r*.26}" fill="#fff"/>`}

/* ---------- heads (local coords, facing right, neck joint at 0,0) ---------- */
function head(kind,P,o){const sn=SN[kind]||13,ow=o.ow;
 const cx=16+sn*.6,rx=6+sn*.7,tip=cx+rx;let back='',skull='',front='';
 const shapes=`<ellipse cx="4" cy="-2" rx="16.5" ry="14.5"/><ellipse cx="${r1(cx)}" cy="3.5" rx="${r1(rx)}" ry="${kind==='wyrm'?9.5:8.6}"/>`;
 if(kind==='west'||kind==='arctic'||kind==='lind'||kind==='drake'){const hc=kind==='arctic'?'#E8F8FF':P.a,hh=kind==='drake'?P.a:hc;
  if(kind==='arctic')back+=pair('<path d="M-2,-11L-9,-33L3,-13Z"/><path d="M7,-13L9,-37L14,-12Z"/>','#CDEFFF',P,ow)+`<path d="M-9,-33L-5,-18M9,-37L10,-20" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
  else if(kind==='lind')back+=pair('<ellipse cx="-4" cy="-14" rx="6" ry="12" transform="rotate(-24 -4 -14)"/><ellipse cx="7" cy="-15" rx="5" ry="10" transform="rotate(8 7 -15)"/>',P.a,P,ow);
  else if(kind==='drake')front+=pair(`<path d="M${r1(tip-12)},-2L${r1(tip-6)},-16L${r1(tip-1)},-2Z"/>`,P.a,P,ow)+pair('<path d="M-6,-12L-14,-22L0,-14Z"/><path d="M4,-14L0,-28L10,-13Z"/>',P.a,P,ow);
  else back+=pair('<path d="M-4,-12Q-14,-28 -28,-26Q-16,-19 -8,-6Z"/><path d="M5,-14Q-2,-32 -14,-36Q-6,-24 0,-10Z"/>',hh,P,ow)}
 if(kind==='east'){back+=[0,1,2,3].map(i=>`<path d="M${-6-i*3},${-12+i*7}Q${-26-i*4},${-22+i*9} ${-34-i*3},${-6+i*10}Q${-22-i*3},${-8+i*7} ${-6-i*2},${-2+i*5}Z" fill="${P.a2}" stroke="${P.o}" stroke-width="1.5" stroke-linejoin="round"/>`).join('');
  back+=`<g fill="none" stroke-linecap="round"><path d="M2,-14Q-2,-30 8,-40M3,-24Q-6,-30 -10,-28" stroke="${P.o}" stroke-width="6"/><path d="M2,-14Q-2,-30 8,-40M3,-24Q-6,-30 -10,-28" stroke="${P.a}" stroke-width="3"/></g>`;
  front+=`<g fill="none" stroke="${P.a}" stroke-width="2.6" stroke-linecap="round"><path d="M${r1(tip-8)},8C${r1(tip+6)},18 ${r1(tip-6)},30 ${r1(tip+6)},42"/><path d="M${r1(tip-12)},4C${r1(tip-2)},20 ${r1(tip-16)},30 ${r1(tip-6)},44"/></g>`;
  front+=`<circle cx="${r1(tip+12)}" cy="-4" r="6.5" fill="${P.g}" stroke="${P.a}" stroke-width="2"/><circle cx="${r1(tip+10)}" cy="-6" r="2" fill="#fff"/>`}
 if(kind==='fish')back+=pair('<path d="M-4,-12L-20,-34L-12,-14L-28,-24L-14,-8L-28,-14L-8,-2Z"/>',P.a,P,ow)+pair('<ellipse cx="-4" cy="6" rx="10" ry="5" transform="rotate(30 -4 6)"/>',P.a,P,ow);
 if(kind==='amph')back+=[-26,0,24].map((a,i)=>pair(`<ellipse cx="0" cy="-22" rx="5" ry="14" transform="rotate(${a-10} 2 -8)"/>`,i===1?P.a2:P.a,P,ow)).join('');
 if(kind==='fey')back+=`<g fill="none" stroke-linecap="round"><path d="M0,-14Q-4,-34 12,-42M6,-14Q10,-34 26,-36" stroke="${P.o}" stroke-width="3.6"/><path d="M0,-14Q-4,-34 12,-42M6,-14Q10,-34 26,-36" stroke="${P.a}" stroke-width="1.8"/></g><circle cx="12" cy="-42" r="4" fill="${P.g}" stroke="${P.a}"/><circle cx="26" cy="-36" r="4" fill="${P.g}" stroke="${P.a}"/>`;
 if(kind==='wyrm')back+=pair('<path d="M-6,-12L-14,-24L-2,-14Z"/><path d="M4,-14L2,-28L10,-13Z"/>',P.a,P,ow);
 skull=pair(shapes,o.col||P.m,P,ow);
 const bl=`<ellipse cx="${r1(cx-4)}" cy="8" rx="8" ry="6" fill="${P.b}" opacity=".9"/>`;
 const cheek=`<ellipse cx="13" cy="7" rx="5" ry="3.2" fill="#F4A6B0" opacity=".6"/>`;
 const nose=`<circle cx="${r1(tip-6)}" cy="0" r="1.5" fill="${P.o}"/><circle cx="${r1(tip-10)}" cy="-1" r="1.2" fill="${P.o}"/>`;
 const md=o.mood||'neutral',ex=8,ey=-6,er=(kind==='fey'?5.8:5.4)*o.ey,mx0=r1(tip-18),mx1=r1(tip-1),mc=r1(tip-9);
 const arc=up=>`<path d="M${r1(ex-er-1)},${r1(ey+(up?1.5:-.5))}Q${ex},${r1(ey+(up?-er*1.3:er*1.1))} ${r1(ex+er+1)},${r1(ey+(up?1.5:-.5))}" fill="none" stroke="${P.o}" stroke-width="2.4" stroke-linecap="round"/>`;
 const lid=CUR.on?`<ellipse cx="${ex}" cy="${ey}" rx="${r1(er+1.6)}" ry="0" fill="${o.col||P.m}">${am('ry',`0;0;${r1(er+1.4)};0`,4.2,(o.bid||0)%3)}</ellipse>`.replace('<animate ','<animate keyTimes="0;.9;.95;1" '):'';
 let ew,mouth,xh='';
 if(md==='happy')ew=arc(true);else if(md==='sleepy')ew=arc(false);
 else if(md==='love')ew=`<g transform="translate(${ex} ${ey})"><path d="M0,${r1(er*.9)}C${r1(-er*1.8)},${r1(-er*.2)} ${r1(-er*.9)},${r1(-er*1.5)} 0,${r1(-er*.4)}C${r1(er*.9)},${r1(-er*1.5)} ${r1(er*1.8)},${r1(-er*.2)} 0,${r1(er*.9)}Z" fill="#FF6FA5" stroke="${P.o}" stroke-width="1.2"/>${an('scale','1 1;1.18 1.18;1 1',.9)}</g>`;
 else{ew=eye(ex,ey,er,P,o.glowEye,md==='hungry'?-1.8:0)+lid;
  if(o.act==='fire')ew+=`<path d="M${r1(ex-er-1)},${r1(ey-er-4.5)}L${r1(ex+er+1)},${r1(ey-er-1)}" stroke="${P.o}" stroke-width="2.4" stroke-linecap="round"/>`;
  if(md==='sad')ew+=`<path d="M${r1(ex-er-1)},${r1(ey-er-1)}L${r1(ex+er+1)},${r1(ey-er-4.5)}" stroke="${P.o}" stroke-width="2.2" stroke-linecap="round"/><path d="M${ex+1},${r1(ey+er+1)}q-3,5 0,7q3,-2 0,-7z" fill="#8FDDF5" stroke="#4A93C4" stroke-width=".8">${an('translate','0 0;0 7;0 0',2)}${am('opacity','1;.2;1',2)}</path>`}
 if(md==='happy')mouth=`<path d="M${mx0},7Q${mc},19 ${mx1},6Z" fill="${P.o}"/><path d="M${r1(tip-14)},13Q${mc},17 ${r1(tip-5)},12Z" fill="#F4837D"/>`;
 else if(md==='sleepy')mouth=`<ellipse cx="${mc}" cy="9" rx="2.2" ry="1.6" fill="${P.o}"/>`;
 else if(md==='sad')mouth=`<path d="M${mx0},12Q${mc},6 ${mx1},10" fill="none" stroke="${P.o}" stroke-width="1.8" stroke-linecap="round"/>`;
 else if(md==='hungry')mouth=`<ellipse cx="${mc}" cy="10" rx="5" ry="4.6" fill="${P.o}"/><ellipse cx="${mc}" cy="12" rx="3" ry="2" fill="#F4837D"/><path d="M${mc},15q-2,4 0,6q2,-2 0,-6z" fill="#BFEFFF" stroke="#4A93C4" stroke-width=".7">${an('translate','0 0;0 6;0 0',1.6)}${am('opacity','1;.3;1',1.6)}</path>`;
 else mouth=`<path d="M${mx0},8Q${mc},14 ${mx1},6" fill="none" stroke="${P.o}" stroke-width="1.8" stroke-linecap="round"/>`;
 if(o.act==='eat')mouth=`<ellipse cx="${mc}" cy="9.5" rx="5.2" ry="${CUR.on?1:3.4}" fill="${P.o}">${amT('ry',[1,5,1,5,1,5,1,1,1,1],ETK,ET)}</ellipse><ellipse cx="${mc}" cy="11.6" rx="3" ry="1.2" fill="#F4837D" opacity=".9"/>`;
 if(o.act==='fire')mouth=`<path d="M${mx0},5Q${mc},26 ${mx1},4Z" fill="${P.o}"/><path d="M${r1(tip-15)},13Q${mc},20 ${r1(tip-4)},12Z" fill="#F4837D"/>`;
 if(md==='sleepy')xh=[0,1].map(i=>`<text x="${r1(tip-6+i*8)}" y="${-16-i*8}" font-size="${12-i*2}" font-weight="800" fill="#7f9bd1" font-family="Fredoka,sans-serif">z${an('translate','0 0;5 -10',2.6,i*1.1)}${am('opacity','0;1;0',2.6,i*1.1)}</text>`).join('');
 if(md==='love')xh=[0,1,2].map(i=>`<path d="M0,3C-5,-1 -3,-6 0,-3C3,-6 5,-1 0,3Z" transform="translate(${r1(tip-12+i*7)} ${-18-i*3})" fill="#FF6FA5">${an('translate','0 0;2 -14',2+i*.3,i*.6)}${am('opacity','0;1;0',2+i*.3,i*.6)}</path>`).join('');
 if(o.act==='sleep'&&CUR.on)xh+=`<circle cx="${r1(tip-1)}" cy="3" r="1" fill="#DDF3FA" fill-opacity=".85" stroke="#7f9bd1" stroke-width="1">${am('r','1;5.5;1',4.2)}</circle>`;
 const jet=o.act==='fire'?jetSvg(tip,P,o):'';
 let gem='';if(o.rar>=5)gem=`<path d="M6,-16L10,-12L6,-8L2,-12Z" fill="#FF7FD0" stroke="#fff" stroke-width="1"/>`;
 const bl2=(md==='happy'||md==='love')?`<ellipse cx="13" cy="7" rx="6.5" ry="4" fill="#FF8FB0" opacity=".55"/>`:'';
 return back+skull+bl+cheek+bl2+nose+mouth+ew+front+gem+xh+jet}
const H=(kind,P,o,x,y,ang,s,flip)=>{const m=CUR.map(x,y),X=m[0],Y=m[1],sg=flip?-1:1,k=s*o.st.hs,th=ang+CUR.hd*sg;
 if(CUR.heads)CUR.heads.push({kind,x:X,y:Y,th,k,sg});
 return `<g>${CUR.hact?CUR.hact(X,Y,sg):''}<g transform="translate(${r1(X)} ${r1(Y)}) rotate(${r1(th)}) scale(${r1(sg*k)} ${r1(k)})">${an('rotate',`0;${r1(2.6*CUR.am)};0;${r1(-1.6*CUR.am)};0`,3.6)}${head(kind,P,o)}</g></g>`};
/* mouth position relative to the neck joint, in world units (used to put the food under the snout) */
function mouthOff(h){const mx=22+1.3*(SN[h.kind]||13)-4,my=8,t=h.th*Math.PI/180,c=Math.cos(t),s=Math.sin(t);return[c*h.sg*h.k*mx-s*h.k*my,s*h.sg*h.k*mx+c*h.k*my]}

/* ---------- element decoration ---------- */
const star=(x,y,s,c)=>`<path d="M${x},${y-s}L${x+s*.28},${y-s*.28}L${x+s},${y}L${x+s*.28},${y+s*.28}L${x},${y+s}L${x-s*.28},${y+s*.28}L${x-s},${y}L${x-s*.28},${y-s*.28}Z" fill="${c}">${am('opacity','1;.25;1',2.2+(x%5)/4,(x%7)/6)}</path>`;
function flame(x,y,s,rot){return `<g transform="translate(${x} ${y}) rotate(${rot||0}) scale(${s})">${an('scale','1 1;1.1 1.22;.94 .9;1 1',.7,(x%5)/10)}<path d="M0,0C-14,-6 -10,-22 -2,-30C-2,-20 6,-18 6,-26C16,-18 12,-4 0,0Z" fill="#FF8A3D"/><path d="M0,-1C-8,-5 -6,-16 0,-21C2,-14 8,-12 5,-5Z" fill="#FFC857"/><path d="M0,-2C-4,-5 -2,-11 1,-13C3,-9 5,-7 2,-3Z" fill="#FFF2C0"/></g>`}
function decor(sp,P,A,o){const s=o.st,k=s.rn;let t='';
 switch(sp.deco){
 case 'fire':t+=flame(A.tail[0],A.tail[1],1.1*(.5+.5*k),-20)+flame(A.head[0],A.head[1]+6,.55*(.5+.5*k),0);for(let i=0;i<5;i++)t+=`<circle class="sp" cx="${A.back[0]-40+i*22}" cy="${A.back[1]-50-(i%2)*14}" r="${1.6+(i%3)*.5}" fill="#FFC857">${an('translate','0 0;0 -16',1.8+i*.2,i*.3)}${am('opacity','1;0',1.8+i*.2,i*.3)}</circle>`;break;
 case 'water':for(let i=0;i<6;i++){const x=A.back[0]-60+i*26,y=A.back[1]-30-(i*13)%40;t+=`<g>${an('translate','0 0;0 -9;0 0',3+i*.4,i*.3)}<circle cx="${x}" cy="${y}" r="${4+(i%3)*2}" fill="#fff" fill-opacity=".35" stroke="#fff" stroke-width="1.6"/><circle cx="${x-1.5}" cy="${y-1.5}" r="1.2" fill="#fff"/></g>`}break;
 case 'leaf':t+=`<g transform="translate(${A.head[0]} ${A.head[1]+8})"><path d="M0,0Q-2,-8 0,-14" stroke="#4F9D5F" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M0,-11C-12,-12 -14,-22 -6,-24C-2,-20 0,-16 0,-11Z" fill="#8FC98A" stroke="#2f5a3a" stroke-width="1.4"/><path d="M0,-11C12,-12 14,-22 6,-24C2,-20 0,-16 0,-11Z" fill="#C6E58E" stroke="#2f5a3a" stroke-width="1.4"/></g>`;
  for(let i=0;i<3;i++)t+=`<path d="M0,0C-8,-3 -6,-12 0,-14C6,-12 8,-3 0,0Z" transform="translate(${A.tail[0]+i*8} ${A.tail[1]-10-i*6}) rotate(${-30+i*20})" fill="#C6E58E" stroke="#2f5a3a" stroke-width="1.2"/>`;break;
 case 'storm':{const c=(x,y,s0)=>`<g fill="#fff" stroke="#c9c6ff" stroke-width="1.5"><circle cx="${x}" cy="${y}" r="${12*s0}"/><circle cx="${x+14*s0}" cy="${y+3*s0}" r="${10*s0}"/><circle cx="${x-14*s0}" cy="${y+4*s0}" r="${9*s0}"/><rect x="${x-20*s0}" y="${y+4*s0}" width="${40*s0}" height="${8*s0}" rx="${4*s0}" stroke="none"/></g>`;
  t=`<g>${an('translate','0 0;7 0;0 0',6)}${c(A.back[0]-60,176,1.1)}</g><g>${an('translate','0 0;-6 0;0 0',7)}${c(A.back[0]+50,184,.9)}</g>`;t+=`<path d="${SH.bolt}" transform="translate(${A.head[0]-34} ${A.head[1]+36}) scale(1.6)" fill="#FFE066" stroke="#c99a00" stroke-width="1"/><path d="${SH.bolt}" transform="translate(${A.tail[0]+14} ${A.tail[1]-22}) scale(1.2)" fill="#FFE066" stroke="#c99a00" stroke-width="1"/>`;break}
 case 'light':t+=`<g>${an('translate','0 0;0 -2.5;0 0',2.4)}<ellipse cx="${A.head[0]}" cy="${A.head[1]-2}" rx="17" ry="5" fill="none" stroke="#FFD86B" stroke-width="3.2"/><ellipse cx="${A.head[0]}" cy="${A.head[1]-2}" rx="17" ry="5" fill="none" stroke="#fff" stroke-width="1" opacity=".8"/></g>`+star(A.back[0]-50,A.back[1]-40,7,'#fff')+star(A.back[0]+40,A.back[1]-56,5,'#FFD86B')+star(A.tail[0]+10,A.tail[1]-26,4,'#FFB3D9');break;
 case 'shadow':for(let i=0;i<4;i++)t+=`<ellipse cx="${A.back[0]-60+i*38}" cy="${186-(i%2)*6}" rx="${22-i*2}" ry="6" fill="#4b3a78" opacity=".35">${an('translate','0 0;6 0;0 0',4+i)}</ellipse>`;t+=`<path d="M${A.tail[0]},${A.tail[1]}q10,-20 -2,-34q18,10 10,26z" fill="#B38CFF" opacity=".5"/>`+star(A.head[0]+20,A.head[1]-12,5,'#E56BFF')+star(A.back[0]-40,A.back[1]-50,4,'#B38CFF');break;
 case 'earth':for(let i=0;i<3;i++)t+=`<path d="M0,0L-5,-5L-1,-11L6,-8L5,0Z" transform="translate(${A.back[0]-50+i*44} ${A.back[1]-52-(i%2)*16})" fill="#A89880" stroke="#5a4331" stroke-width="1.4"/>`;t+=`<g fill="#7DB070" stroke="#3f6a38" stroke-width="1.2"><circle cx="${A.back[0]}" cy="${A.back[1]-22}" r="6"/><circle cx="${A.back[0]+8}" cy="${A.back[1]-24}" r="4.5"/></g>`;break;
 case 'ice':for(let i=0;i<4;i++){const x=A.back[0]-58+i*36,y=A.back[1]-46-(i%2)*18;t+=`<g stroke="#fff" stroke-width="1.8" stroke-linecap="round" transform="translate(${x} ${y})"><path d="M0,-6V6M-5,-3L5,3M-5,3L5,-3"/>${an('translate','0 0;2 12',3+i*.5,i*.4)}${am('opacity','0;1;0',3+i*.5,i*.4)}</g>`}
  t+=`<path d="M0,0L-4,-10L0,-20L4,-10Z" transform="translate(${A.tail[0]} ${A.tail[1]-4}) rotate(-30)" fill="#BFEFFF" stroke="#35708f" stroke-width="1.4"/>`;break;
 case 'corn':t+=`<g transform="translate(${A.tail[0]+4} ${A.tail[1]-8}) rotate(-30)"><path d="M-4,0Q-16,-8 -10,-22Q-4,-12 2,-4Z" fill="#8FC46A" stroke="#4a6f2f" stroke-width="1.2"/><path d="M4,0Q16,-8 10,-22Q4,-12 -2,-4Z" fill="#6FA84F" stroke="#4a6f2f" stroke-width="1.2"/><ellipse cx="0" cy="-14" rx="6.5" ry="12" fill="#FFE066" stroke="#a07a10" stroke-width="1.4"/><g fill="#E0B43A"><circle cx="-2.5" cy="-19" r="1.5"/><circle cx="2.5" cy="-19" r="1.5"/><circle cx="-2.5" cy="-14" r="1.5"/><circle cx="2.5" cy="-14" r="1.5"/><circle cx="-2.5" cy="-9" r="1.5"/><circle cx="2.5" cy="-9" r="1.5"/></g></g>`+star(A.back[0]+30,A.back[1]-56,4,'#FFE98A');break;
 case 'rice':for(let i=0;i<2;i++){const x=A.back[0]-30+i*46,y=A.back[1]-30;t+=`<g transform="translate(${x} ${y}) rotate(${i?14:-10})"><path d="M0,0Q-4,-18 8,-34" stroke="#6FA84F" stroke-width="2.2" fill="none" stroke-linecap="round"/>${[0,1,2,3,4].map(j=>`<ellipse cx="${r1(7-j*1.3+(j%2?4:-2))}" cy="${-34+j*5}" rx="2.4" ry="4" fill="#E8C45A" stroke="#a07a10" stroke-width=".8" transform="rotate(${(j%2?1:-1)*24} ${r1(7-j*1.3)} ${-34+j*5})"/>`).join('')}</g>`}
  for(let i=0;i<5;i++)t+=`<ellipse cx="${A.back[0]-60+i*30}" cy="${A.back[1]-62+(i%2)*10}" rx="2" ry="3.2" fill="#F5E7A0" stroke="#c9a640" stroke-width=".8"/>`;break;
 case 'omni':{const cc=['#F28B6B','#6FB7E0','#8FC98A','#FFC857','#B38CFF'];for(let i=0;i<5;i++)t+=star(A.back[0]-70+i*34,A.back[1]-60-(i%2)*14,5+(i%2)*2,cc[i]);break}
 }return t}

/* ---------- action effects ---------- */
const BR={fire:['flame','#FF8A3D','#FFC857','#FFF2C0'],water:['drop','#6FB7E0','#A5E3F0','#FFFFFF'],leaf:['leaf','#6BAA6E','#C6E58E','#F2F0C8'],storm:['bolt','#8E8BE0','#FFE066','#FFFFFF'],light:['star','#FFE49A','#FFFFFF','#FFB3D9'],shadow:['smoke','#50427A','#B38CFF','#E56BFF'],earth:['rock','#A6805B','#C9A27C','#7DB070'],ice:['flake','#7FD3F2','#BFEFFF','#FFFFFF'],corn:['kern','#F2D45C','#FFE98A','#FFFFFF'],rice:['grain','#E8C45A','#F5E7A0','#BFE3A8'],omni:['flame','#F28B6B','#6FB7E0','#B38CFF']};
function puff(k,c,i){const c1=c[1],c2=c[2],c3=c[3];switch(k){
 case 'flame':return `<path d="M0,0C-14,-6 -10,-22 -2,-30C-2,-20 6,-18 6,-26C16,-18 12,-4 0,0Z" transform="translate(-4 0) rotate(90) scale(.9)" fill="${c1}"/><path d="M0,-1C-8,-5 -6,-16 0,-21C2,-14 8,-12 5,-5Z" transform="translate(-2 0) rotate(90) scale(.9)" fill="${c2}"/>`;
 case 'drop':return `<ellipse rx="7" ry="4.5" fill="${c2}" stroke="${c1}" stroke-width="1.5"/><circle cx="-2" cy="-1.5" r="1.4" fill="${c3}"/>`;
 case 'leaf':return `<path d="${SH.leaf}" transform="rotate(${90+(i%3-1)*25}) scale(.85)" fill="${i%2?c2:c1}" stroke="#2f5a3a" stroke-width="1.4"/>`;
 case 'bolt':return `<path d="${SH.bolt}" transform="rotate(90) scale(1.3)" fill="${c2}" stroke="#c99a00" stroke-width="1"/>`;
 case 'star':return `<path d="M0,-8L2.3,-2.3L8,0L2.3,2.3L0,8L-2.3,2.3L-8,0L-2.3,-2.3Z" fill="${c2}" stroke="${c1}" stroke-width="1.2"/>`;
 case 'smoke':return `<ellipse rx="9" ry="7" fill="${c1}" opacity=".55"/><ellipse cx="3" cy="-1" rx="5" ry="4" fill="${c2}" opacity=".6"/>`;
 case 'rock':return `<path d="${SH.rock}" transform="rotate(${i*50}) scale(.95)" fill="${i%2?c2:c1}" stroke="#5a4331" stroke-width="1.3"/>`;
 case 'flake':return `<path d="M0,-7V7M-6,-3.5L6,3.5M-6,3.5L6,-3.5" stroke="${c3}" stroke-width="1.8" stroke-linecap="round"/><circle r="1.8" fill="${c2}"/>`;
 case 'kern':return `<circle r="5.5" fill="${c3}" stroke="${c1}" stroke-width="1.2"/><circle cx="-2.2" cy="-1.5" r="3.2" fill="${c2}"/><circle cx="2" cy="1.6" r="2.6" fill="${c1}" opacity=".8"/>`;
 default:return `<ellipse rx="3.6" ry="2.2" fill="${c1}" stroke="#a07a10" stroke-width=".8"/><ellipse cx="-.6" cy="-.6" rx="1.6" ry=".8" fill="${c3}"/>`}}
/* breath jet, drawn in the head's local space (so it follows the head), mouth at (tip-1, 7) */
function jetSvg(tip,P,o){const B=o.brt||BR.fire,k=B[0],L=64,mx=r1(tip-1),my=7,dense=['flame','smoke','drop','flake'].indexOf(k)>=0;
 const cone=(s,col,op)=>{const f=n=>r1(n*s);return `<path d="M0,-2C${f(L*.4)},${f(-5)} ${f(L*.8)},${f(-19)} ${f(L)},${f(-25)}Q${f(L+12)},0 ${f(L)},${f(25)}C${f(L*.8)},${f(19)} ${f(L*.4)},7 0,6Z" fill="${col}" opacity="${op}"/>`};
 let pf='';for(let i=0;i<7;i++){const x=14+i*11,y=((i%2)?-1:1)*(1+i*1.4),z=.55+i*.12,d=.6+(i%3)*.08;
  pf+=`<g transform="translate(${x} ${r1(y)}) scale(${r1(z)})">${an('translate',`0 0;${16+i} ${r1(-y*.2)}`,d,i*.09)}${am('opacity','0;1;0',d,i*.09)}${puff(k,B,i)}</g>`}
 const glow=CUR.on?`<circle cx="${mx}" cy="${my}" r="0" fill="${B[2]}" opacity="0">${amT('r',[0,0,8,3,0,0],[0,.08,.28,.34,.4,1],FT)}${amT('opacity',[0,0,.9,.9,0,0],[0,.08,.28,.34,.4,1],FT)}</circle>`:'';
 return glow+`<g transform="translate(${mx} ${my})">${anT('scale',['.15 .5','.15 .5','1 1','1 1','.5 .6','.15 .5'],[0,.34,.42,.68,.76,1],FT)}${amT('opacity',[0,0,1,1,0,0],[0,.34,.4,.68,.74,1],FT)}${cone(1,B[1],dense?.55:.25)}${cone(.62,B[2],dense?.85:.4)}${cone(.3,B[3],dense?.95:.5)}${pf}</g>`}
/* food on the ground: shrinks bite by bite in sync with the head's chewing, crumbs pop out */
function foodSvg(x,y,col){
 const crumbs=[.22,.38,.54].map((b,bi)=>[-1,0,1].map((d,j)=>{const dx=d*9+bi*2-2;return `<circle cx="0" cy="-8" r="${r1(1.5+(j%2)*.7)}" fill="${col}" opacity="0">${anT('translate',['0 0','0 0',`${dx} -16`,`${r1(dx*1.4)} 2`,`${r1(dx*1.4)} 2`],[0,b-.02,b+.04,b+.12,1],ET)}${amT('opacity',[0,0,1,0,0],[0,b-.02,b,b+.12,1],ET)}</circle>`}).join('')).join('');
 return `<g transform="translate(${r1(x)} ${r1(y)})"><g>${anT('scale',['1 1','1 1','.78 .78','.55 .55','.3 .3','.01 .01','.01 .01','1 1'],[0,.14,.22,.38,.54,.64,.9,1],ET)}<ellipse cx="0" cy="0" rx="11" ry="3" fill="#000" opacity=".12"/><circle cx="0" cy="-8.5" r="8.5" fill="${col}" stroke="#5a2f2a" stroke-width="1.6"/><path d="M-4,-12Q-5,-15 -2,-16" stroke="#fff" stroke-opacity=".7" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M0,-17Q0,-21 3,-23" stroke="#5a3a1a" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M1,-20C6,-25 12,-22 11,-19C7,-17 3,-18 1,-20Z" fill="#6FA84F" stroke="#3f6a38" stroke-width="1.2"/></g>${crumbs}</g>`}
const cloud=(x,y,s0)=>`<g fill="#fff" stroke="#c9c6ff" stroke-width="1.5" opacity=".92"><circle cx="${x}" cy="${y}" r="${r1(12*s0)}"/><circle cx="${r1(x+14*s0)}" cy="${r1(y+3*s0)}" r="${r1(10*s0)}"/><circle cx="${r1(x-14*s0)}" cy="${r1(y+4*s0)}" r="${r1(9*s0)}"/><rect x="${r1(x-20*s0)}" y="${r1(y+4*s0)}" width="${r1(40*s0)}" height="${r1(8*s0)}" rx="${r1(4*s0)}" stroke="none"/></g>`;
/* wingless body plans get small wings while flying (the Eastern lung rides on clouds instead) */
function flyFx(plan,P,o,A){const bx=A.back[0],by=A.back[1],ws=o.st.ws;
 if(plan==='drake'||plan==='lind'||plan==='wyrm'||plan==='hydra')return batWing(bx+24,by-8,.85*ws,P,P.d,o.ow)+batWing(bx+10,by-6,1.02*ws,P,P.w,o.ow);
 if(plan==='sea')return featherWing(bx+14,by-4,.95*ws,P,o.ow*.8);
 return ''}

/* ---------- body plans ---------- */
const PLANS={
 western(P,o,id){const T=tube([[16,126],[30,152],[66,160],[108,146],[148,130],[166,108],[172,88]],[2,8,19,23,19,13,12]);
  return {pre:batWing(130,126,.8*o.st.ws,P,P.d,o.ow)+batWing(118,128,1*o.st.ws,P,P.w,o.ow)+leg(92,148,24,14,P,P.d,o.ow)+leg(142,146,26,14,P,P.d,o.ow),
   body:tubeSvg(T,P,o)+ridge(T,P,'crys',.2,.9,5,.9*(.4+.6*o.st.rn),1)+leg(104,150,24,15,P,null,o.ow)+leg(154,146,26,15,P,null,o.ow),
   J:[176,84],head:H('arctic',P,o,176,84,-8,1),A:{tail:[16,126],head:[178,62],back:[110,128]}}},
 wyvern(P,o){const T=tube([[22,150],[44,168],[80,164],[104,142],[118,116],[132,92],[146,78]],[2,8,17,22,18,13,11]);
  return {pre:batWing(130,110,.95*o.st.ws,P,P.d,o.ow)+leg(96,148,26,15,P,P.d,o.ow)+batWing(116,114,1.15*o.st.ws,P,P.w,o.ow),
   body:tubeSvg(T,P,o)+ridge(T,P,'flame',.2,.92,5,.9*(.4+.6*o.st.rn),1)+leg(110,150,25,16,P,null,o.ow),
   J:[152,66],head:H('west',P,o,152,66,-6,1),A:{tail:[22,150],head:[152,44],back:[112,112]}}},
 lung(P,o){const T=tube([[18,152],[48,170],[92,164],[120,140],[112,110],[140,90],[168,90],[178,76]],[2,8,13,14,13,12,11,10]);
  return {pre:'',body:leg(72,166,12,9,P,P.d,o.ow)+leg(104,158,13,9,P,P.d,o.ow)+tubeSvg(T,P,o)+ridge(T,P,'leaf'===o.sp.ridge?'leaf':o.sp.ridge,.14,.95,4,.8*(.4+.6*o.st.rn),1,P.a2)+leg(84,166,12,10,P,null,o.ow),
   J:[182,70],head:H('east',P,o,182,70,-28,.9),A:{tail:[18,152],head:[186,48],back:[112,112]}}},
 wyrm(P,o){const T=tube([[14,158],[44,168],[84,158],[112,166],[146,152],[166,130],[172,104]],[2,10,16,18,17,14,12]);
  return {pre:'',body:tubeSvg(T,P,o)+ridge(T,P,'tri',.15,.95,4,.9*(.4+.6*o.st.rn),1),J:[178,96],head:H('wyrm',P,o,178,96,-10,1),A:{tail:[14,158],head:[180,76],back:[110,150]}}},
 sea(P,o){const T=tube([[40,92],[24,128],[52,162],[100,164],[134,138],[126,104],[148,80],[178,72]],[2,8,14,16,15,13,12,11]);
  const fin=(x,y,r)=>`<g transform="translate(${x} ${y}) rotate(${r})">${pair('<path d="M0,0Q-18,-4 -26,-20Q-10,-18 0,-8Q-6,2 0,0Z"/><path d="M0,0Q-20,6 -30,0Q-12,-4 0,0Z"/>',P.a,P,o.ow)}</g>`;
  return {pre:fin(40,92,-90)+fin(136,126,200),body:tubeSvg(T,P,o)+ridge(T,P,'fin',.12,.92,4,.9*(.4+.6*o.st.rn),1)+fin(124,132,170),
   J:[184,66],head:H('fish',P,o,184,66,-14,.95),A:{tail:[40,86],head:[186,44],back:[128,112]}}},
 amph(P,o){const T=tube([[18,152],[50,168],[92,160],[126,140],[134,110],[156,88],[180,82]],[2,8,14,17,15,12,10]);
  return {pre:featherWing(122,126,1.05*o.st.ws,P,o.ow*.8),body:tubeSvg(T,P,o)+ridge(T,P,'leaf',.2,.9,5,.8*(.4+.6*o.st.rn),1)+featherWing(128,122,.8*o.st.ws,P,o.ow*.8),
   J:[186,76],head:H('amph',P,o,186,76,-10,1),A:{tail:[18,152],head:[186,54],back:[120,126]}}},
 hydra(P,o){const mk=(pts,rs,pal)=>{const Q=Object.assign({},P,pal),T=tube(pts,rs);return{T,s:tubeSvg(T,Q,Object.assign({},o,{col:pal.m,belly:true})),Q}};
  const B=tube([[20,148],[50,166],[92,160],[132,150]],[2,10,22,24]);
  const n1=mk([[126,146],[138,112],[146,76]],[12,9,8],HEADPAL.f),n2=mk([[134,148],[166,134],[192,124]],[12,9,8],HEADPAL.w),n3=mk([[120,146],[104,118],[92,92]],[12,9,8],HEADPAL.l);
  const hd=(Q,x,y,a,fl)=>H('west',Object.assign({},P,Q),Object.assign({},o,{col:Q.m}),x,y,a,.68,fl);
  return {pre:n3.s+n2.s+n1.s+leg(86,154,22,15,P,P.d,o.ow),body:tubeSvg(B,P,o)+ridge(B,P,'tri',.2,.8,5,.8*(.4+.6*o.st.rn),1)+leg(112,154,22,16,P,null,o.ow),
   J:[132,148],head:hd(HEADPAL.l,88,82,10,true)+hd(HEADPAL.w,198,118,8)+hd(HEADPAL.f,150,68,-14),A:{tail:[20,148],head:[150,46],back:[90,140]}}},
 drake(P,o){const T=tube([[14,150],[38,162],[72,160],[114,146],[150,134],[170,126]],[2,8,18,24,22,17]);
  return {pre:leg(70,152,22,17,P,P.d,o.ow)+leg(128,148,24,17,P,P.d,o.ow),body:tubeSvg(T,P,o)+ridge(T,P,'rock',.15,.9,4,1*(.4+.6*o.st.rn),1)+leg(88,152,22,19,P,null,o.ow)+leg(148,148,24,19,P,null,o.ow),
   J:[178,116],head:H('drake',P,o,178,116,8,1),A:{tail:[14,150],head:[178,96],back:[110,134]}}},
 fey(P,o,id){const T=tube([[22,142],[48,164],[90,158],[118,134],[126,106],[146,86]],[1.5,7,13,15,12,10]);
  return {pre:butterflyWing(142,96,.95*o.st.ws,P,id,o.ow,true)+butterflyWing(130,100,1.12*o.st.ws,P,id,o.ow,false),body:tubeSvg(T,P,o)+leg(108,136,12,6,P,null,o.ow),
   J:[152,78],head:H('fey',P,o,152,78,-12,.95),A:{tail:[22,142],head:[152,56],back:[118,118]}}},
 lind(P,o){const T=tube([[14,160],[44,172],[90,166],[126,154],[152,138],[168,116]],[2,9,16,19,16,13]);
  return {pre:leg(142,148,22,13,P,P.d,o.ow),body:tubeSvg(T,P,o)+ridge(T,P,'husk',.15,.9,4,.9*(.4+.6*o.st.rn),1)+leg(126,156,20,14,P,null,o.ow),
   J:[174,108],head:H('lind',P,o,174,108,-6,1),A:{tail:[14,160],head:[174,86],back:[110,152]}}}
};

function inner(species,stage,opt){opt=opt||{};const sp=SP[species]||SP.fire,st=ST[Math.max(0,Math.min(2,stage==null?2:stage))],id='da'+(++UID),rar=opt.rar|0,P=sp.pal;
 const act=(opt.action&&opt.action!=='idle'&&ACT[opt.action])?opt.action:'idle',AC=ACT[act];
 const mood=act!=='idle'?AC.mood:(MOODS.indexOf(opt.mood)>=0?opt.mood:'neutral'),rm=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
 const AM=act!=='idle'?AC.am:{neutral:1,happy:1.5,sleepy:.25,hungry:.7,sad:.5,love:1.2}[mood];
 CUR={on:opt.anim!==false&&!rm,am:AM,wa:act==='fly'?3.2:AM,ws:act==='fly'?2.4:1,br:act==='sleep'?2.4:AM,mood,act,hd:act!=='idle'?AC.hd:({sleepy:12,sad:8,hungry:-5}[mood]||0),warp:null,map:(x,y)=>[x,y],hact:null,heads:null,sq:null};
 if(act==='sleep'){CUR.sq={sx:1.05,sy:.7};CUR.hact=()=>an('translate','0 0;0 2.5;0 0',4.2)}
 else if(act==='eat')CUR.hact=(X,Y,sg)=>anT('rotate',[-30,0,8,0,8,0,8,0,-30,-30].map(a=>`${a*sg} ${r1(X)} ${r1(Y)}`),ETK,ET);
 else if(act==='fire')CUR.hact=(X,Y,sg)=>anT('rotate',[0,-26,-26,5,5,0,0].map(a=>`${a*sg} ${r1(X)} ${r1(Y)}`),FTK,FT)+anT('translate',[[0,0],[-5,3],[-5,3],[4,-1],[4,-1],[0,0],[0,0]].map(p=>`${p[0]*sg} ${p[1]}`),FTK,FT);
 const o={ow:2.4,st,ey:st.ey,sp,rar,glowEye:P.glowEye,col:null,mood,bid:UID,act,brt:BR[opt.breath==='fire'?'fire':sp.deco]||BR.fire};
 const top=hs=>hs.reduce((a,b)=>b.y<a.y?b:a);
 let R,food='';
 if(act==='eat'||act==='sleep'){
  /* pass 1: find the head, then bend the neck (warp) so the mouth reaches the ground; pass 2: draw for real */
  CUR.heads=[];R=PLANS[sp.plan](P,o,id);
  const h=top(CUR.heads),sq=CUR.sq,mo=mouthOff(h),A0=R.A;
  let jx=h.x+(act==='eat'?4:2),jy=(act==='eat'?163:170)-mo[1];
  if(sq){jx=120+(jx-120)/sq.sx;jy=176+(jy-176)/sq.sy}
  const D=[jx-h.x,jy-h.y],bx=A0.back[0],by=A0.back[1],den=Math.max(12,by+8-h.y);
  CUR.warp=(x,y)=>{const w=sst(cl((by+8-y)/den))*sst(cl((x-bx+12)/46));return[x+D[0]*w,y+D[1]*w]};
  CUR.map=(x,y)=>{const p=CUR.warp(x,y);return sq?[120+(p[0]-120)*sq.sx,176+(p[1]-176)*sq.sy]:p};
  CUR.heads=[];R=PLANS[sp.plan](P,o,id);
  if(act==='eat'){const h2=top(CUR.heads),m=mouthOff(h2);food=foodSvg(h2.x+m[0]+3,174,opt.food||'#E8504A')}
 }else R=PLANS[sp.plan](P,o,id);
 const auraA=[0,0,.14,.26,.36,.5][rar];
 let aura=auraA?`<circle cx="120" cy="120" r="${rar>=5?104:92}" fill="url(#${id}a)" opacity="${auraA*2}"/>`:'';
 let spk='';if(rar>=4)for(let i=0;i<(rar>=5?7:4);i++){const a=i*2.4+.5,x=120+Math.cos(a)*(78+i%3*8),y=110+Math.sin(a)*(62+i%2*10);spk+=star(r1(x),r1(y),3.5+i%3,i%2?'#FFF3B0':'#fff')}
 const defs=`<defs><radialGradient id="${id}a"><stop offset="0" stop-color="${P.g}" stop-opacity=".9"/><stop offset="1" stop-color="${P.g}" stop-opacity="0"/></radialGradient><linearGradient id="${id}w" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${P.w}"/><stop offset="1" stop-color="${P.a}"/></linearGradient></defs>`;
 const gw=72*st.sc+22;
 const ground=act==='fly'?`<g transform="translate(108 176)">${an('scale','1 1;.8 .8;1 1',1.3)}<ellipse cx="0" cy="0" rx="${r1(gw*.78)}" ry="7" fill="#34483C" opacity=".1"/></g>`:`<ellipse cx="108" cy="176" rx="${r1(gw*(act==='sleep'?1.12:1))}" ry="8" fill="#34483C" opacity="${act==='sleep'?.18:.13}"/>`;
 let A=R.A;if(act==='eat'||act==='sleep'){const m=CUR.map;A={tail:m(A.tail[0],A.tail[1]),head:m(A.head[0],A.head[1]),back:m(A.back[0],A.back[1])}}
 const deco=decor(sp,P,A,o);
 const sc=st.sc,J=R.J||[150,90],a1=CUR.am;
 const hop=(act==='idle'&&(mood==='happy'||mood==='love'))?an('translate','0 0;0 -5;0 0;0 0',1.1):'';
 const fx=act==='fly'?flyFx(sp.plan,P,o,A):'';
 let bodyG=`<g>${an('rotate',`${r1(-1.6*a1)} ${J[0]} ${J[1]};${r1(1.6*a1)} ${J[0]} ${J[1]};${r1(-1.6*a1)} ${J[0]} ${J[1]}`,3.2)}${fx}${R.pre}${R.body}</g>`;
 if(CUR.sq)bodyG=`<g transform="translate(120 176) scale(${CUR.sq.sx} ${CUR.sq.sy}) translate(-120 -176)">${bodyG}</g>`;
 let inside=bodyG+food+(R.head||'')+deco;
 let wind='',w1='',w2='';
 if(act==='fly'){
  if(!WINGED[sp.plan])inside=`<g>${an('rotate',`-2.5 ${A.tail[0]} ${A.tail[1]};2.5 ${A.tail[0]} ${A.tail[1]};-2.5 ${A.tail[0]} ${A.tail[1]}`,1.3)}${inside}</g>`;
  wind=[0,1,2].map(i=>`<path d="M${150+i*18},${64+i*34}h${26+i*6}" stroke="${P.a}" stroke-width="2.6" stroke-linecap="round" opacity=".5">${an('translate','30 0;-70 0',.9+i*.15,i*.25)}${am('opacity','0;.6;0',.9+i*.15,i*.25)}</path>`).join('');
  if(sp.plan==='lung'&&sp.deco!=='storm')wind+=`<g>${an('translate','0 0;-6 0;0 0',3)}${cloud(80,186,1)}</g><g>${an('translate','0 0;6 0;0 0',3.4)}${cloud(158,190,.8)}</g>`;
  w1=`<g transform="translate(120 176) scale(.92) translate(-120 -176)"><g transform="translate(0 -20) rotate(-5 120 150)">${an('translate','0 4;0 -5;0 4',1.3)}`;w2='</g></g>';
 }else if(act==='fire'){
  w1=`<g transform="translate(-18 0)">${anT('translate',['0 0','0 0','-4 1','-4 1','0 0','0 0'],[0,.3,.38,.7,.82,1],FT)}`;w2='</g>';
 }
 return defs+aura+spk+ground+wind+`<g transform="translate(120 176) scale(${sc}) translate(-120 -176)">${w1}<g>${hop}<g transform="translate(120 176)">${an('scale',`1 1;${r1(1+.012*CUR.br)} ${r1(1+.03*CUR.br)};1 1`,mood==='sleepy'?4.2:2.6)}<g transform="translate(-120 -176)">${inside}</g></g></g>${w2}</g>`}
const MOODS=['neutral','happy','sleepy','hungry','sad','love'];
function moodFrom(s){s=s||{};if(s.loved)return 'love';if(s.en<25)return 'sleepy';if(s.hu<30)return 'hungry';if(s.ha<30)return 'sad';if(s.ha>=85)return 'happy';return 'neutral'}
function svg(species,stage,opt){return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 200" overflow="visible" width="${(opt&&opt.size)||240}" role="img" aria-label="Rồng ${SP[species]?SP[species].n:''}">${inner(species,stage,opt)}</svg>`}
function g(species,stage,opt){return `<g transform="translate(-120 -176)">${inner(species,stage,opt)}</g>`}
root.DragonArt={svg,g,inner,moodFrom,MOODS,ACTIONS:Object.keys(ACT),SPECIES:SP,ORDER:Object.keys(SP)};
if(typeof module!=='undefined')module.exports=root.DragonArt;
})(typeof window!=='undefined'?window:globalThis);
