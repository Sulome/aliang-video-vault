/* 白膜化 + 自动配色渲染层
   1) 从风格图提取调色板（Python 预生成，本文件只读取）
   2) 把动效包的原色按「亮度排序」映射到调色板 —— 保持原来的明暗层次
   3) 不动 pack.js 一行，MIT 原貌保留 */
(function(global){
  const DEF = { mode:'white', ink:[255,255,255], palette:null, bgAlpha:0.0, minContrast:0.16, dropBg:true };

  function hex2rgba(h){
    h=h.replace('#','');
    if(h.length===3) h=h.split('').map(c=>c+c).join('');
    return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16),1];
  }
  function lum(c){ return (0.2126*c[0]+0.7152*c[1]+0.0722*c[2])/255; }
  function parseColor(s){
    if(typeof s!=='string') return null;
    s=s.trim(); let m;
    if((m=/^#([0-9a-f]{3})$/i.exec(s))){const h=m[1];return [parseInt(h[0]+h[0],16),parseInt(h[1]+h[1],16),parseInt(h[2]+h[2],16),1];}
    if((m=/^#([0-9a-f]{6})$/i.exec(s))){const h=m[1];return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16),1];}
    if((m=/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s)))
      return [+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]];
    if(s==='transparent') return [0,0,0,0];
    /* hsl()/hsla() —— 有些包用它画液体/夜景 */
    if((m=/^hsla?\(\s*(-?[\d.]+)(?:deg)?\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s))){
      const hh=((+m[1])%360+360)%360/360, ss=+m[2]/100, ll=+m[3]/100;
      const q=ll<0.5? ll*(1+ss) : ll+ss-ll*ss, pp=2*ll-q;
      const hue2=function(t){
        if(t<0)t+=1; if(t>1)t-=1;
        if(t<1/6) return pp+(q-pp)*6*t;
        if(t<1/2) return q;
        if(t<2/3) return pp+(q-pp)*(2/3-t)*6;
        return pp;
      };
      const R=Math.round(hue2(hh+1/3)*255), G=Math.round(hue2(hh)*255), B=Math.round(hue2(hh-1/3)*255);
      return [R,G,B,m[4]===undefined?1:+m[4]];
    }
    return null;
  }

  let OPT=Object.assign({},DEF);
  let SORTED=null, SORTED_L=null, THREE=null;

  function sat(c){ const mx=Math.max(c[0],c[1],c[2]), mn=Math.min(c[0],c[1],c[2]); return mx?(mx-mn)/mx:0; }
  /* 量底图在某块的亮度，决定用亮墨还是暗墨 */
  function bgLumOf(imgCanvas, x, y, w, h){
    try{
      const k = imgCanvas.getContext('2d');
      const d = k.getImageData(Math.max(0,x|0), Math.max(0,y|0), Math.max(1,Math.min(w|0,600)), Math.max(1,Math.min(h|0,600))).data;
      let s=0,n=0;
      for(let i=0;i<d.length;i+=16){ s += (0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2])/255; n++; }
      return n? s/n : 0.5;
    }catch(e){ return 0.5; }
  }

  function prepPalette(pal){
    if(!pal||!pal.length){ SORTED=null; THREE=null; return; }
    const arr=pal.map(p=>typeof p==='string'?hex2rgba(p):p).filter(Boolean);
    arr.sort((a,b)=>lum(a)-lum(b));
    SORTED=arr; SORTED_L=arr.map(lum);
    // 挑三档「够亮、够艳」的色做动效主色（保证与底图拉开对比）
    const scored = arr.map(c=>({c, s: sat(c)*0.6 + lum(c)*0.4}))
                      .sort((x,y)=>y.s-x.s).map(o=>o.c);
    const top = scored.length>=3 ? scored.slice(0,3) : scored.concat([scored[0],scored[0]]).slice(0,3);
    // 三档按亮度重排，保持原动效的明暗层次
    THREE = top.slice().sort((a,b)=>lum(a)-lum(b));
    // 保证中间那档与底图拉开对比
    if(lum(THREE[2])<0.55) THREE[2] = [255,255,255,1];
    if(lum(THREE[0])<0.25) THREE[0] = THREE[1];
  }

  /* 原色 → 目标色：按亮度在调色板里找最近的一档，保留原透明度 */
  function mapColor(rgba){
    const [r,g,b,a]=rgba;
    if(a===0) return 'rgba(0,0,0,0)';
    const L=lum(rgba);
    const bgL = (OPT.bgLum===undefined)?0.5:OPT.bgLum;
    const inkLight = bgL < 0.42;          // 底图暗 → 用亮墨；底图亮 → 用暗墨
    if(OPT.mode==='white'){
      const LL = OPT.invert ? (1-L) : L;        /* 亮底卡反相：白底变透明、深字变亮墨 */
      if(LL<0.17) return 'rgba(0,0,0,0)';
      let w=(LL-0.17)/0.83; w=Math.pow(w,1.15);
      const o = 255;
      return `rgba(${o},${o},${o},${Math.min(1,a*(0.25+0.75*w)).toFixed(3)})`;
    }
    // palette 模式：按原色亮度分三档，映射到调色板里「对比最强」的三色
    if(!SORTED) return `rgba(${r},${g},${b},${a})`;
    const gi = L<0.33 ? 0 : (L<0.66 ? 1 : 2);
    let c = THREE[gi];
    // 底图亮 → 暗墨；底图暗 → 亮墨
    const bgL2 = (OPT.bgLum===undefined)?0.5:OPT.bgLum;
    if(bgL2 >= 0.55 && lum(c) > 0.45) c = [18,18,22,1];
    // 极暗的原色（背景块）在 palette 模式下降透明度，别糊住底图
    let aa=a;
    if(L<0.10) aa=a*0.18;
    else if(L<0.22) aa=a*0.55;
    return `rgba(${c[0]},${c[1]},${c[2]},${Math.min(1,aa).toFixed(3)})`;
  }

  const cache=new WeakMap();
  function wrap(ctx){
    if(!ctx) return ctx;
    if(cache.has(ctx)) return cache.get(ctx);
    if(ctx.__cbProxy) return ctx;          /* 已经是包过的，别再套一层 */
    const px=new Proxy(ctx,{
      get(t,k){
        if(k==='fillRect' && OPT.dropBg){
          return function(x,y,w2,h2){
            /* 铺满整块画布的纯色底（卡自带背景块）在丢底模式下不画 */
            try{
              const cw=t.canvas?t.canvas.width:0, chh=t.canvas?t.canvas.height:0;
              if(cw&&chh && x<=cw*0.03 && y<=chh*0.03 && (x+w2)>=cw*0.97 && (y+h2)>=chh*0.97) return;
            }catch(e){}
            return t.fillRect(x,y,w2,h2);
          };
        }
        if(k==='__cbProxy') return true;
        if(k==='fillStyle'||k==='strokeStyle') return t['__'+k];
        if(k==='shadowColor') return 'rgba(0,0,0,0)';
        /* 渐变：hook 掉 addColorStop，让渐变色也被映射（否则蓝弧/青色液体全都漏网） */
        if(k==='createLinearGradient'||k==='createRadialGradient'||k==='createConicGradient'){
          const creator=t[k].bind(t);
          return function(){
            const g=creator.apply(null,arguments);
            if(!g||typeof g.addColorStop!=='function') return g;
            if(g.__hooked) return g;
            const orig=g.addColorStop.bind(g);
            g.addColorStop=function(off,col){
              const p=parseColor(col);
              return orig(off, p?mapColor(p):col);
            };
            g.__hooked=true;
            return g;
          };
        }
        const v=t[k]; return typeof v==='function'?v.bind(t):v;
      },
      set(t,k,v){
        if(k==='fillStyle'||k==='strokeStyle'){
          t['__'+k]=v; const p=parseColor(v);
          t[k]=p?mapColor(p):v; return true;
        }
        if(k==='shadowColor'){ t[k]='rgba(0,0,0,0)'; return true; }
        t[k]=v; return true;
      }
    });
    cache.set(ctx,px); return px;
  }

  /* 像素兜底：遇到 drawImage(图片/整块离屏) 拦不到颜色的情况，按亮度重写像素 */
  function pixelPass(k,w,h){
    let im; try{ im=k.getImageData(0,0,w,h); }catch(e){ return; }
    const d=im.data, bgL=(OPT.bgLum===undefined?0.5:OPT.bgLum), inkLight=bgL<0.42;
    if(OPT.mode==='white'){
      const inv = !!OPT.invert;
      for(let i=0;i<d.length;i+=4){
        if(d[i+3]===0) continue;
        let L=(0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2])/255;
        if(inv) L = 1-L;
        if(L<0.17){ d[i+3]=0; continue; }
        let ww=(L-0.17)/0.83; ww=Math.pow(ww,1.15);
        d[i]=255; d[i+1]=255; d[i+2]=255;
        d[i+3]=Math.min(255,d[i+3]*(0.25+0.75*ww));
      }
    } else if(OPT.mode==='palette' && THREE){
      for(let i=0;i<d.length;i+=4){
        if(d[i+3]===0) continue;
        const L=(0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2])/255;
        const gi=L<0.33?0:(L<0.66?1:2);
        let c=THREE[gi];
        if(bgL>=0.55 && lum(c)>0.45) c=[18,18,22,1];
        d[i]=c[0]; d[i+1]=c[1]; d[i+2]=c[2];
        if(L<0.10) d[i+3]=d[i+3]*0.18;
        else if(L<0.22) d[i+3]=d[i+3]*0.55;
      }
    } else return;
    k.putImageData(im,0,0);
  }

  /* 粗略测一下还有没有彩色（RGB 通道差 > 26 的像素占比） */
  function dirtyRatio(k,w,h){
    let im; try{ im=k.getImageData(0,0,w,h); }catch(e){ return 0; }
    const d=im.data; let n=0, tot=0;
    for(let i=0;i<d.length;i+=4*7){
      if(d[i+3]<10) continue;
      tot++;
      const mx=Math.max(d[i],d[i+1],d[i+2]), mn=Math.min(d[i],d[i+1],d[i+2]);
      if(mx-mn>26) n++;
    }
    return tot? n/tot : 0;
  }


  /* 探一次四边背景亮度（判亮底卡用），结果缓存在 reg.__bgL[key] */
  function edgeBgLum(k,w,h){
    let im; try{ im=k.getImageData(0,0,w,h); }catch(e){ return 0.5; }
    const d=im.data;
    const pick=(x,y)=>{ const i=((y|0)*w+(x|0))*4; return d[i+3]<200?-1:(0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2])/255; };
    const N=14; const vals=[];
    for(let t=0;t<N;t++){
      const fx=Math.round(t/(N-1)*(w-1)), fy=Math.round(t/(N-1)*(h-1));
      [[fx,0],[fx,h-1],[0,fy],[w-1,fy]].forEach(([x,y])=>{ const v=pick(x,y); if(v>=0) vals.push(v); });
    }
    if(!vals.length) return 0.5;
    const hist={}; vals.forEach(v=>{ const b=Math.min(9,Math.floor(v*10)); hist[b]=(hist[b]||0)+1; });
    let best=null;
    Object.keys(hist).forEach(b=>{ if(best===null||hist[b]>hist[best]) best=b; });
    return (best+0.5)/10;
  }

  /* 边缘背景色消除：满铺的纯色底（白底/深蓝底）剥掉，只留骨架 */
  function killBg(k,w,h){
    let im; try{ im=k.getImageData(0,0,w,h); }catch(e){ return false; }
    const d=im.data;
    const pick=(x,y)=>{ const i=((y|0)*w+(x|0))*4; return [d[i],d[i+1],d[i+2],d[i+3]]; };
    const buckets={};
    const N=14;
    for(let t=0;t<N;t++){
      const fx=Math.round(t/(N-1)*(w-1)), fy=Math.round(t/(N-1)*(h-1));
      [[fx,0],[fx,h-1],[0,fy],[w-1,fy]].forEach(([x,y])=>{
        const c=pick(x,y);
        if(c[3]<200) return;
        const key=(c[0]>>4)+','+(c[1]>>4)+','+(c[2]>>4);
        if(!buckets[key]) buckets[key]={n:0,r:0,g:0,b:0};
        const b=buckets[key]; b.n++; b.r+=c[0]; b.g+=c[1]; b.b+=c[2];
      });
    }
    let best=null,total=0;
    Object.keys(buckets).forEach(kk=>{ total+=buckets[kk].n; });
    Object.keys(buckets).forEach(kk=>{
      const b=buckets[kk]; if(!best||b.n>best.n) best=b;
    });
    const need = OPT.dropBg ? 0.70 : 0.55;
    if(!best|| total===0 || best.n/total < need) return false;
    const br=best.r/best.n, bg=best.g/best.n, bb=best.b/best.n;
    const bL=(0.2126*br+0.7152*bg+0.0722*bb)/255;
    if(!OPT.dropBg && bL>0.18 && bL<0.78) return false;   /* 默认：中间调不当背景，怕挖掉内容 */
    let hit=0;
    for(let i=0;i<d.length;i+=4){
      if(d[i+3]===0) continue;
      const dr=d[i]-br, dg=d[i+1]-bg, db=d[i+2]-bb;
      if(dr*dr+dg*dg+db*db < 900){ d[i+3]=0; hit++; }
    }
    if(!hit) return false;
    k.putImageData(im,0,0);
    return true;
  }

  global.ColorBox={
    set(o){ Object.assign(OPT,o||{}); if(o&&'palette' in o) prepPalette(o.palette); return OPT; },
    get(){ return Object.assign({},OPT); },
    wrap: wrap,
    bgLum(imgCanvas,x,y,w,h){ return bgLumOf(imgCanvas,x,y,w,h); },
    clearDirty(packId){
      const reg=global.MotionPrompt.packs[packId];
      if(reg){ delete reg.__dirty; delete reg.__cb; }
    },
    render(targetCtx,packId,no,u,w,h){
      const reg=global.MotionPrompt.packs[packId]; if(!reg) return false;
      if(!reg.__cb) reg.__cb={};
      const key=no+'@'+(w||reg.width)+'x'+(h||reg.height);
      if(!reg.__cb[key]){
        const off=document.createElement('canvas');
        off.width=w||reg.width; off.height=h||reg.height;
        reg.__cb[key]={el:off,ctx:wrap(off.getContext('2d')),w:off.width,h:off.height};
      }
      const o=reg.__cb[key], k=o.ctx;
      if(reg.__bgL===undefined) reg.__bgL={};
      if(OPT.mode!=='orig'){
        var inv = reg.__bgL[key]===undefined ? null : reg.__bgL[key];
        OPT.invert = inv===null ? false : inv;
      }
      k.setTransform(1,0,0,1,0,0); k.clearRect(0,0,o.w,o.h);
      const s=Math.min(o.w/reg.width,o.h/reg.height);
      k.setTransform(s,0,0,s,(o.w-reg.width*s)/2,(o.h-reg.height*s)/2);
      reg.cells[no-1](k,reg.width,reg.height,u);
      if(OPT.mode!=='orig' && reg.__bgL[key]===undefined){
        reg.__bgL[key] = false;   /* 保留开关，默认不反相 */
      }

      /* 颜色拦不住的情况（图片/离屏整块贴、像素位移）：按帧检测，脏了就每帧重写 */
      if(OPT.mode!=='orig'){
        if(reg.__dirty===undefined) reg.__dirty={};
        if(!reg.__dirty[key]){
          if(dirtyRatio(k,o.w,o.h) > 0.02) reg.__dirty[key]=true;
        }
        if(reg.__dirty[key]){
          killBg(k,o.w,o.h);
          pixelPass(k,o.w,o.h);
        } else {
          reg.__bgTried = reg.__bgTried || {};
          if(reg.__bgTried[key] || killBg(k,o.w,o.h)) reg.__bgTried[key]=true;
        }
      }
      if(targetCtx) targetCtx.drawImage(o.el,0,0);
      return true;
    }
  };
})(window);
