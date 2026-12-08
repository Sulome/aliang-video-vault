/* 阿亮视频宝库 · 技法库
   一条技法 = 一段 GLSL 片元着色器 + 一组参数。
   同一条着色器跑两次：网页里实时预览（WebGL），离线用无头浏览器逐帧出参考成片。
   所以「预览看到的」和「成片放出来的」是同一套代码，不会两样。 */
(function (g) {
'use strict';

const PRE = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec4 uCrop;      // x,y = 采样区起点；z,w = 采样区尺寸
uniform float uTime;     // 0..1 循环进度
uniform float uP0,uP1,uP2,uP3;
const float PI = 3.14159265;

float hash11(float p){ return fract(sin(p*127.1)*43758.5453123); }
float hash21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123); }
mat2 rotm(float a){ float s=sin(a), c=cos(a); return mat2(c,-s,s,c); }
float ease(float t){ return t*t*(3.0-2.0*t); }
float pp(){ return 0.5-0.5*cos(6.2831853*uTime); }   // 0→1→0，无缝循环
vec2 safe(vec2 uv){ return (uv-0.5)/1.14+0.5; }      // 安全边距，防止变形后露黑边
vec3 tex(vec2 uv){
  vec2 p = uCrop.xy + clamp(uv,0.0,1.0)*uCrop.zw;
  return texture2D(uTex, p).rgb;
}
float lum(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
`;

const T = [];

/* ───────────────── 运镜 ───────────────── */
T.push({
  id:'dolly', name:'推镜推进', en:'Dolly In', cat:'camera',
  desc:'镜头一点点抵近，画面像被吸进去',
  params:[{label:'幅度',min:0.05,max:0.70,step:0.01,def:0.26},{label:'速度',min:0.4,max:2.0,step:0.1,def:1.0}],
  fs:`
void main(){
  float k = ease(0.5-0.5*cos(6.2831853*uTime*uP1));
  float z = 1.0 + uP0*k;
  vec2 uv = safe(vUv);
  uv = (uv-0.5)/z + 0.5;
  gl_FragColor = vec4(tex(uv), 1.0);
}`});

T.push({
  id:'pullback', name:'拉镜后退', en:'Pull Back', cat:'camera',
  desc:'从局部开始，慢慢退到全景',
  params:[{label:'幅度',min:0.05,max:0.80,step:0.01,def:0.34},{label:'速度',min:0.4,max:2.0,step:0.1,def:1.0}],
  fs:`
void main(){
  float k = ease(0.5-0.5*cos(6.2831853*uTime*uP1));
  float z = 1.0 + uP0*(1.0-k);
  vec2 uv = safe(vUv);
  uv = (uv-0.5)/z + 0.5;
  gl_FragColor = vec4(tex(uv), 1.0);
}`});

T.push({
  id:'pan', name:'横向摇移', en:'Pan', cat:'camera',
  desc:'镜头左右平移，像慢慢转头看',
  params:[{label:'幅度',min:0.01,max:0.12,step:0.005,def:0.045},{label:'速度',min:0.4,max:2.0,step:0.1,def:1.0}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime*uP1);
  vec2 uv = safe(vUv);
  uv.x += (k-0.5)*uP0*2.0;
  gl_FragColor = vec4(tex(uv), 1.0);
}`});

T.push({
  id:'orbit', name:'环绕旋转', en:'Orbit', cat:'camera',
  desc:'画面绕中心轻微转摆，像手托着转',
  params:[{label:'角度',min:0.01,max:0.30,step:0.005,def:0.09},{label:'缩放',min:1.0,max:1.5,step:0.01,def:1.18}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime);
  vec2 uv = vUv-0.5;
  uv = rotm((k-0.5)*uP0*2.0) * uv * uP1;
  uv += 0.5;
  gl_FragColor = vec4(tex(safe(uv)), 1.0);
}`});

T.push({
  id:'handheld', name:'手持晃动', en:'Handheld', cat:'camera',
  desc:'加一点不规则抖动，像真人举着机器',
  params:[{label:'幅度',min:0.002,max:0.02,step:0.001,def:0.006},{label:'频率',min:0.5,max:3.0,step:0.1,def:1.2}],
  fs:`
void main(){
  float t = 6.2831853*uTime;
  vec2 uv = safe(vUv);
  uv.x += uP0*(sin(t)*0.6 + sin(t*2.0+1.7)*0.3 + sin(t*3.0+3.1)*0.1);
  uv.y += uP0*(cos(t*1.0+0.9)*0.5 + cos(t*3.0+2.3)*0.3);
  uv = (uv-0.5)/(1.0+0.010*sin(t*0.5))+0.5;
  gl_FragColor = vec4(tex(uv), 1.0);
}`});

/* ───────────────── 变形 ───────────────── */
T.push({
  id:'liquid', name:'液态流动', en:'Liquid Warp', cat:'warp',
  desc:'整幅画面像液体在缓慢流动',
  params:[{label:'幅度',min:0.002,max:0.05,step:0.001,def:0.018},{label:'波纹密度',min:2.0,max:16.0,step:0.5,def:6.0}],
  fs:`
void main(){
  float t = 6.2831853*uTime;
  vec2 uv = safe(vUv);
  float f = uP1;
  uv.x += uP0*sin(uv.y*f + t);
  uv.y += uP0*cos(uv.x*f*0.8 + t*1.0);
  gl_FragColor = vec4(tex(uv), 1.0);
}`});

T.push({
  id:'wave', name:'波浪位移', en:'Wave Slice', cat:'warp',
  desc:'横向切条上下错动，像水波推过',
  params:[{label:'幅度',min:0.005,max:0.10,step:0.002,def:0.035},{label:'条数',min:4.0,max:60.0,step:1.0,def:18.0}],
  fs:`
void main(){
  float t = 6.2831853*uTime;
  vec2 uv = safe(vUv);
  float n = uP1;
  float y = floor(uv.y*n)/n + 0.5/n;
  uv.x += uP0*sin(y*6.2831853 + t);
  uv.x += uP0*0.4*sin(y*12.566+t*2.0);
  gl_FragColor = vec4(tex(uv), 1.0);
}`});

T.push({
  id:'swirl', name:'漩涡扭曲', en:'Swirl', cat:'warp',
  desc:'中心像被搅了一下，越靠里转得越猛',
  params:[{label:'强度',min:0.1,max:3.0,step:0.05,def:0.9},{label:'半径',min:0.1,max:1.2,step:0.02,def:0.55}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime);
  vec2 p = vUv-0.5;
  float r = length(p);
  float a = uP0*(k-0.5)*2.0*exp(-r/uP1);
  p = rotm(a)*p;
  gl_FragColor = vec4(tex(safe(p+0.5)), 1.0);
}`});

T.push({
  id:'fisheye', name:'鱼眼透视', en:'Fisheye', cat:'warp',
  desc:'像透过鱼眼镜头看，边缘被撑开',
  params:[{label:'强度',min:0.05,max:0.90,step:0.01,def:0.35},{label:'呼吸',min:0.0,max:1.0,step:0.05,def:0.35}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime);
  float amt = uP0*(1.0 + uP1*(k-0.5));
  vec2 p = (vUv-0.5)*2.0;
  float r = length(p);
  float f = 1.0 + amt*r*r;
  p *= f;
  gl_FragColor = vec4(tex(safe(p*0.5+0.5)), 1.0);
}`});

T.push({
  id:'kaleido', name:'万花筒', en:'Kaleidoscope', cat:'warp',
  desc:'扇形折叠再旋转，一朵花一样张开',
  params:[{label:'扇区数',min:3.0,max:12.0,step:1.0,def:6.0},{label:'转速',min:0.0,max:2.0,step:0.05,def:0.5}],
  fs:`
void main(){
  float t = 6.2831853*uTime*uP1;
  vec2 p = (vUv-0.5)*2.0;
  float r = length(p);
  float a = atan(p.y, p.x) + t;
  float seg = 6.2831853/uP0;
  a = abs(mod(a, seg) - seg*0.5);
  a *= 1.0;
  float sc = 1.0 + 0.25*sin(6.2831853*uTime);
  vec2 uv = vec2(cos(a), sin(a))*r*0.5*sc + 0.5;
  gl_FragColor = vec4(tex(safe(uv)), 1.0);
}`});

T.push({
  id:'ripple', name:'水波涟漪', en:'Ripple', cat:'warp',
  desc:'一圈圈水波从中心荡开',
  params:[{label:'幅度',min:0.002,max:0.04,step:0.001,def:0.012},{label:'圈数',min:2.0,max:20.0,step:0.5,def:8.0}],
  fs:`
void main(){
  float t = 6.2831853*uTime;
  vec2 p = vUv-0.5;
  float r = length(p);
  float w = sin(r*uP1*6.2831853 - t*2.0);
  p += normalize(p + 1e-6) * w * uP0 * (1.0-r);
  gl_FragColor = vec4(tex(safe(p+0.5)), 1.0);
}`});

T.push({
  id:'drift', name:'呼吸缩放', en:'Breath Zoom', cat:'warp',
  desc:'不动不扭，只是缓缓地一胀一缩',
  params:[{label:'幅度',min:0.01,max:0.18,step:0.005,def:0.05},{label:'速度',min:0.3,max:2.0,step:0.1,def:0.8}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime*uP1);
  float z = 1.0 + uP0*k;
  vec2 uv = safe(vUv);
  uv = (uv-0.5)/z + 0.5;
  gl_FragColor = vec4(tex(uv), 1.0);
}`});

/* ───────────────── 质感与故障 ───────────────── */
T.push({
  id:'parallax', name:'视差推镜', en:'2.5D Parallax', cat:'warp',
  desc:'按画面明暗猜一个假深度，近处推得快、远处推得慢，像真的往里走',
  params:[{label:'推进',min:0.02,max:0.45,step:0.01,def:0.20},{label:'远近差',min:0.0,max:1.6,step:0.05,def:0.85}],
  fs:`
float depthAt(vec2 uv){
  // 用 8 个方向的小半径采样近似「模糊亮度」，再混中心径向，凑一个假深度
  float s = uRes.x > 0.0 ? 0.012 : 0.012;
  float b = 0.0;
  b += lum(tex(uv+vec2( s,0.0))); b += lum(tex(uv+vec2(-s,0.0)));
  b += lum(tex(uv+vec2(0.0, s))); b += lum(tex(uv+vec2(0.0,-s)));
  b += lum(tex(uv+vec2( s, s)*0.7)); b += lum(tex(uv+vec2(-s, s)*0.7));
  b += lum(tex(uv+vec2( s,-s)*0.7)); b += lum(tex(uv+vec2(-s,-s)*0.7));
  b /= 8.0;
  float r = length((uv-0.5)*vec2(1.0,0.85))*1.35;
  return clamp(b*0.58 + (1.0-r)*0.42, 0.0, 1.0);
}
void main(){
  float k = ease(0.5-0.5*cos(6.2831853*uTime));
  vec2 uv = safe(vUv);
  float d = depthAt(uv);
  float z = 1.0 + uP0*k*(0.45 + d*uP1);
  vec2 q = (uv-0.5)/z + 0.5;
  // 近处额外向外散开，制造分层位移
  q += (uv-0.5)*uP0*k*0.25*(d-0.5)*uP1;
  gl_FragColor = vec4(tex(q),1.0);
}`});

T.push({
  id:'mirror', name:'镜像折叠', en:'Mirror Fold', cat:'warp',
  desc:'画面沿中线对折再缓缓张开，像翻书',
  params:[{label:'张合',min:0.0,max:1.0,step:0.02,def:0.55},{label:'方向',min:0.0,max:1.0,step:1.0,def:1.0}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime);
  vec2 uv = safe(vUv);
  float side = uP1 > 0.5 ? 1.0 : -1.0;
  float fold = mix(0.50, 0.06, uP0*k);
  vec2 q = uv;
  // 右半边压缩成折叠宽度，左半边镜像补上
  float x = uv.x;
  if (x > 0.5) x = 0.5 + (x-0.5)*mix(1.0, 0.14, uP0*k);
  else         x = 0.5 - (0.5-x)*mix(1.0, 0.14, uP0*k);
  q.x = x;
  // 折线处加一点纵向伸缩，像纸被掰弯
  q.y = 0.5 + (q.y-0.5)/(1.0 + uP0*k*0.6*exp(-abs(uv.x-0.5)*8.0));
  vec3 col = tex(q);
  // 折痕亮线
  float crease = exp(-pow((uv.x-0.5)/0.012,2.0));
  col += crease*uP0*k*0.35;
  col = mix(col, col*vec3(1.0,1.0,1.0)+0.02, 0.0);
  gl_FragColor = vec4(col,1.0);
}`});

T.push({
  id:'datamosh', name:'数据摩斯', en:'Datamosh', cat:'warp',
  desc:'把画面切成块，让上一块的像素拖到下一块，像视频坏掉',
  params:[{label:'块大小',min:8.0,max:90.0,step:2.0,def:34.0},{label:'拖尾',min:0.05,max:0.9,step:0.02,def:0.45}],
  fs:`
void main(){
  vec2 uv = safe(vUv);
  float n = uRes.x / max(2.0,uP0);
  vec2 g = floor(uv*n);
  vec2 seedv = vec2(hash21(g*0.37+floor(uTime*12.0)),
                   hash21(g*0.91+floor(uTime*12.0)+7.0))-0.5;
  // 每块从它「上一帧的位置」采样，制造拖影堆积
  vec2 p = uv - seedv*uP1*0.10*(0.4+0.6*(0.5-0.5*cos(6.2831853*uTime)));
  vec3 col = tex(p);
  // 块内颜色整体偏移，像运动矢量错了
  vec3 tint = vec3(hash21(g+1.7), hash21(g+3.3), hash21(g+5.9));
  col = mix(col, col*0.35 + tint*0.42, uP1*0.30);
  // 部分块亮一下
  float flash = step(0.93, hash21(g*1.3+floor(uTime*10.0)));
  col += flash*0.35*uP1;
  gl_FragColor = vec4(min(col,vec3(1.35)),1.0);
}`});

T.push({
  id:'slice', name:'切片故障', en:'Slice Glitch', cat:'fx',
  desc:'横条错位加红蓝分离，一条故障带扫过',
  params:[{label:'错位量',min:0.0,max:0.35,step:0.01,def:0.16},{label:'条数',min:6.0,max:60.0,step:1.0,def:22.0}],
  fs:`
void main(){
  vec2 uv = safe(vUv);
  float n = uP1;
  float row = floor(uv.y*n);
  float scan = 0.5+0.5*sin(6.2831853*uTime);
  float near = exp(-pow((uv.y-scan)*3.0,2.0));
  float off = (hash11(row*7.13+floor(uTime*8.0))-0.5)*2.0*uP0*near;
  uv.x += off;
  vec3 col;
  col.r = tex(uv + vec2(off*0.28,0.0)).r;
  col.g = tex(uv).g;
  col.b = tex(uv - vec2(off*0.28,0.0)).b;
  gl_FragColor = vec4(col,1.0);
}`});

T.push({
  id:'chroma', name:'RGB 色散', en:'Chromatic Aberration', cat:'fx',
  desc:'红绿蓝三层错开，边缘泛彩光',
  params:[{label:'偏移',min:0.0,max:0.05,step:0.001,def:0.016},{label:'节奏',min:0.3,max:2.0,step:0.1,def:1.0}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime*uP1);
  vec2 p = vUv-0.5;
  float d = uP0*(0.45+0.55*k)*(0.25+length(p)*1.6);
  vec2 dir = normalize(p+1e-6);
  vec3 col;
  col.r = tex(safe(p + dir*d + 0.5)).r;
  col.g = tex(safe(p + 0.5)).g;
  col.b = tex(safe(p - dir*d + 0.5)).b;
  // 色散处再压一点亮度，边缘更像镜头
  col *= 1.0 - 0.10*length(col-vec3(lum(col)))*length(p)*2.0;
  gl_FragColor = vec4(col,1.0);
}`});

T.push({
  id:'crt', name:'扫描线', en:'CRT Scanline', cat:'fx',
  desc:'横向暗线往下滚，像老显示器',
  params:[{label:'线密度',min:80.0,max:900.0,step:10.0,def:340.0},{label:'强度',min:0.1,max:0.9,step:0.05,def:0.45}],
  fs:`
void main(){
  vec2 uv = safe(vUv);
  vec3 col = tex(uv);
  float t = uTime*6.2831853;
  float scan = 0.5+0.5*sin(uv.y*uP0 + t*3.0);
  col *= 1.0 - uP1*(1.0-scan);
  float band = smoothstep(0.0,0.08,abs(fract(uTime)-uv.y));
  col *= 0.92 + 0.12*band;
  col += 0.012*sin(uv.y*uP0*3.0 + t*20.0);
  gl_FragColor = vec4(col,1.0);
}`});

T.push({
  id:'pixel', name:'像素化', en:'Pixelate', cat:'fx',
  desc:'一格一格放大再收回，像信号掉了',
  params:[{label:'格数',min:20.0,max:200.0,step:5.0,def:70.0},{label:'循环',min:0.2,max:2.0,step:0.1,def:0.7}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime*uP1);
  float n = mix(uP0*8.0, uP0, k);
  vec2 uv = safe(vUv);
  vec2 q = floor(uv*n)/n + 0.5/n;
  vec3 col = tex(q);
  float lv = mix(24.0, 6.0, k);
  col = floor(col*lv + 0.5)/lv;
  gl_FragColor = vec4(col,1.0);
}`});

T.push({
  id:'halftone', name:'半调网点', en:'Halftone', cat:'fx',
  desc:'用大小不一的圆点重新排出一张图',
  params:[{label:'网点数',min:60.0,max:340.0,step:5.0,def:190.0},{label:'强度',min:0.0,max:1.0,step:0.05,def:0.85}],
  fs:`
void main(){
  vec2 uv = safe(vUv);
  float n = uP0;
  vec2 cell = floor(uv*n);
  vec2 c = (cell+0.5)/n;
  float l = 1.0 - lum(tex(c));
  vec2 f = fract(uv*n) - 0.5;
  float d = length(f);
  float t = 0.5-0.5*cos(6.2831853*uTime);
  float r = 0.62*sqrt(l)*(0.75+0.35*t);
  float dot_ = smoothstep(r, r-0.09, d);
  vec3 base = tex(c);
  vec3 col = mix(base, base*dot_*1.15 + base*0.10, uP1);
  gl_FragColor = vec4(col,1.0);
}`});

T.push({
  id:'grain', name:'颗粒噪点', en:'Film Grain', cat:'fx',
  desc:'加一层会抖的胶片颗粒，顺便压暗角',
  params:[{label:'颗粒',min:0.0,max:0.20,step:0.005,def:0.07},{label:'暗角',min:0.0,max:0.9,step:0.05,def:0.45}],
  fs:`
void main(){
  vec2 uv = safe(vUv);
  vec3 col = tex(uv);
  float t = floor(uTime*24.0);
  float n = hash21(uv*uRes.xy*0.7 + vec2(t*13.0, t*7.0));
  col += (n-0.5)*uP0*2.0;
  float r = length((vUv-0.5)*vec2(1.0,0.85))*1.35;
  col *= mix(1.0, smoothstep(1.15,0.25,r), uP1);
  gl_FragColor = vec4(col,1.0);
}`});

T.push({
  id:'posterize', name:'色彩阶跃', en:'Posterize', cat:'fx',
  desc:'颜色一层层减少，越来越像海报',
  params:[{label:'最低阶数',min:2.0,max:12.0,step:1.0,def:3.0},{label:'循环',min:0.2,max:2.0,step:0.1,def:0.7}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime*uP1);
  vec2 uv = safe(vUv);
  vec3 col = tex(uv);
  float lv = mix(40.0, max(2.0,uP0), k);
  col = floor(col*lv + 0.5)/lv;
  // 越阶跃越推饱和度，像丝网印刷
  float g = lum(col);
  col = mix(vec3(g), col, 1.0+0.55*k);
  col *= 1.0+0.05*k;
  gl_FragColor = vec4(clamp(col,0.0,1.0),1.0);
}`});

/* ───────────────── 光效 ───────────────── */
T.push({
  id:'bloom', name:'光晕呼吸', en:'Bloom Breath', cat:'light',
  desc:'亮部一圈圈晕开，再慢慢收回去',
  params:[{label:'光晕',min:0.0,max:1.6,step:0.05,def:0.85},{label:'半径',min:0.004,max:0.06,step:0.002,def:0.028}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime);
  vec2 uv = safe(vUv);
  vec3 col = tex(uv);
  vec3 glow = vec3(0.0);
  for(int i=0;i<12;i++){
    float a = float(i)*0.5235988;
    vec2 o = vec2(cos(a),sin(a))*uP1*(0.3+1.5*k);
    vec3 s = tex(uv+o);
    glow += max(s-0.34, 0.0);
  }
  glow /= 12.0;
  // 横向拉一条变形光带（anamorphic streak）
  vec3 streak = vec3(0.0);
  for(int i=1;i<=6;i++){
    float dx = float(i)*uP1*2.2;
    streak += max(tex(uv+vec2(dx,0.0))-0.40,0.0);
    streak += max(tex(uv-vec2(dx,0.0))-0.40,0.0);
  }
  streak /= 12.0;
  col += glow*uP0*(0.5+0.9*k)*vec3(0.95,0.97,1.0);
  col += streak*uP0*(0.25+0.75*k)*vec3(0.55,0.72,1.0);
  gl_FragColor = vec4(min(col,vec3(1.6)),1.0);
}`});

T.push({
  id:'zoomburst', name:'径向拉丝', en:'Zoom Burst', cat:'light',
  desc:'中心不动，四周被向外拉开成放射线',
  params:[{label:'强度',min:0.02,max:0.30,step:0.005,def:0.13},{label:'采样数',min:4.0,max:16.0,step:1.0,def:12.0}],
  fs:`
void main(){
  float k = 0.5-0.5*cos(6.2831853*uTime);
  vec2 c = vec2(0.5);
  vec2 uv = safe(vUv);
  float amt = uP0*(0.25+0.75*k);
  float n = uP1;
  vec3 acc = vec3(0.0);
  for(int i=0;i<16;i++){
    if(float(i) >= n) break;
    float s = 1.0 + amt*(float(i)/(n-1.0)-0.5)*2.0;
    acc += tex((uv-c)/s + c);
  }
  gl_FragColor = vec4(acc/n,1.0);
}`});

T.push({
  id:'sweep', name:'光带扫过', en:'Light Sweep', cat:'light',
  desc:'一道斜光从画面上扫过去，像反光',
  params:[{label:'亮度',min:0.1,max:1.6,step:0.05,def:0.75},{label:'宽度',min:0.03,max:0.45,step:0.01,def:0.16}],
  fs:`
void main(){
  vec2 uv = safe(vUv);
  vec3 col = tex(uv);
  float p = fract(uTime*1.0);
  float pos = mix(-0.35, 1.35, p);
  float band = exp(-pow((uv.x + uv.y*0.35 - pos)/uP1, 2.0));
  col += band*uP0*vec3(1.0,0.96,0.88)*0.75;
  col += band*uP0*0.25;
  gl_FragColor = vec4(col,1.0);
}`});

g.TECHS = T;
g.TECH_PRE = PRE;
g.TECH_CATS = [
  {k:'camera', name:'运镜',    desc:'镜头怎么动'},
  {k:'warp',   name:'变形',    desc:'画面被扭成什么形状'},
  {k:'fx',     name:'质感与故障', desc:'错位、噪点、质感变化'},
  {k:'light',  name:'光效',    desc:'光怎么在画面里走'},
];
})(window);
