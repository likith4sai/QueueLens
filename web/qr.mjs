// QR Model 2 version 5-L (106 UTF-8 bytes), mask 0.
export function qrMatrix(value){
 const bytes=new TextEncoder().encode(value);if(bytes.length>106)throw Error("Link too long");
 const bits=[];const put=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1)};
 put(4,4);put(bytes.length,8);for(const b of bytes)put(b,8);put(0,Math.min(4,864-bits.length));while(bits.length%8)bits.push(0);
 const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));for(let i=0;data.length<108;i++)data.push(i%2?17:236);
 const mul=(a,b)=>{let r=0;while(b){if(b&1)r^=a;b>>=1;a<<=1;if(a&256)a^=285}return r};
 let g=[1],root=1;for(let i=0;i<26;i++){const n=Array(g.length+1).fill(0);g.forEach((v,j)=>{n[j]^=v;n[j+1]^=mul(v,root)});g=n;root=mul(root,2)}
 const work=[...data,...Array(26).fill(0)];for(let i=0;i<data.length;i++){const f=work[i];if(f)g.forEach((v,j)=>work[i+j]^=mul(v,f))}
 const code=[...data,...work.slice(108)],size=37,m=Array.from({length:size},()=>Array(size).fill(null));
 const set=(x,y,b)=>{if(x>=0&&y>=0&&x<size&&y<size)m[y][x]=!!b};
 for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
 for(const [cx,cy] of [[3,3],[33,3],[3,33]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy));set(cx+dx,cy+dy,d!==2&&d!==4)}
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(30+dx,30+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);
 let rem=8;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);const fmt=((8<<10)|rem)^0x5412,b=i=>(fmt>>>i)&1;
 for(let i=0;i<=5;i++)set(8,i,b(i));set(8,7,b(6));set(8,8,b(7));set(7,8,b(8));for(let i=9;i<15;i++)set(14-i,8,b(i));
 for(let i=0;i<8;i++)set(size-1-i,8,b(i));for(let i=8;i<15;i++)set(8,size-15+i,b(i));set(8,size-8,true);
 let pos=0;for(let right=size-1;right>=1;right-=2){if(right===6)right=5;for(let v=0;v<size;v++){const y=((right+1)&2)===0?size-1-v:v;for(let j=0;j<2;j++){const x=right-j;if(m[y][x]!==null)continue;const raw=pos<code.length*8?((code[pos>>>3]>>>(7-pos%8))&1):0;set(x,y,raw^((x+y)%2===0));pos++}}}return m;
}

export function qrSvg(value){
 const m=qrMatrix(value),size=m.length+8;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+size*12+'" height="'+size*12+'" viewBox="-4 -4 '+size+' '+size+'" shape-rendering="crispEdges"><rect x="-4" y="-4" width="'+size+'" height="'+size+'" fill="#fff"/><g fill="#000">'+m.flatMap((r,y)=>r.map((v,x)=>v?'<rect x="'+x+'" y="'+y+'" width="1" height="1"/>':'')).join("")+'</g></svg>';
}
