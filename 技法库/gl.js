/* 阿亮视频宝库 · 技法库渲染核心
   一个页面只开一个 WebGL 上下文：卡片缩略图、悬停动画、大预览全部从它画过去。
   离线出参考成片时也用同一个文件，所以「网页里看到的」和「成片里的」是同一套着色器。 */
(function (g) {
'use strict';

const VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.0,1.0); }
`;

function compile(gl, type, src){
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || '';
    gl.deleteShader(sh);
    throw new Error(log.trim());
  }
  return sh;
}

function makeRenderer(canvas, pre){
  const gl = canvas.getContext('webgl', {
    preserveDrawingBuffer: true, antialias: false, alpha: false,
    premultipliedAlpha: false, powerPreference: 'high-performance'
  });
  if (!gl) throw new Error('这个浏览器没开 WebGL');

  // 一个铺满屏幕的三角带
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1,-1,  1,-1, -1,1,
    -1, 1,  1,-1,  1,1
  ]), gl.STATIC_DRAW);

  const vsObj = compile(gl, gl.VERTEX_SHADER, VS);
  const progs = Object.create(null);
  const errs = Object.create(null);

  const texObj = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texObj);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE,
    new Uint8Array([26, 26, 30]));

  let lastTexSrc = null;

  function program(id){
    if (progs[id] !== undefined) return progs[id];
    const tech = (g.TECHS || []).find(t => t.id === id);
    if (!tech) { progs[id] = null; errs[id] = '找不到这条技法：' + id; return null; }
    try {
      const fsObj = compile(gl, gl.FRAGMENT_SHADER, pre + tech.fs);
      const p = gl.createProgram();
      gl.attachShader(p, vsObj);
      gl.attachShader(p, fsObj);
      gl.bindAttribLocation(p, 0, 'aPos');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error((gl.getProgramInfoLog(p) || '').trim());
      }
      const loc = {
        uTex: gl.getUniformLocation(p, 'uTex'),
        uRes: gl.getUniformLocation(p, 'uRes'),
        uCrop: gl.getUniformLocation(p, 'uCrop'),
        uTime: gl.getUniformLocation(p, 'uTime'),
        uP: [0,1,2,3].map(i => gl.getUniformLocation(p, 'uP' + i))
      };
      progs[id] = { p, loc };
      errs[id] = null;
    } catch (e) {
      progs[id] = null;
      errs[id] = String(e.message || e);
    }
    return progs[id];
  }

  /* 把图片按 16:9 cover 铺进纹理；crop 是原图里的采样矩形（0..1） */
  function setImage(img, crop){
    const c = crop || { x:0, y:0, w:1, h:1 };
    const W = img.naturalWidth || img.width;
    const H = img.naturalHeight || img.height;
    const sx = c.x * W, sy = c.y * H, sw = c.w * W, sh = c.h * H;
    const TW = 1920, TH = 1080;
    const off = setImage.cv || (setImage.cv = document.createElement('canvas'));
    off.width = TW; off.height = TH;
    const ctx = off.getContext('2d');
    ctx.fillStyle = '#141419';
    ctx.fillRect(0, 0, TW, TH);
    const sc = Math.max(TW / sw, TH / sh);
    const dw = sw * sc, dh = sh * sc;
    ctx.drawImage(img, sx, sy, sw, sh, (TW - dw) / 2, (TH - dh) / 2, dw, dh);
    gl.bindTexture(gl.TEXTURE_2D, texObj);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, off);
    lastTexSrc = off;
    return off;
  }

  function render(id, params, time){
    const pr = program(id);
    if (!pr) return false;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(pr.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texObj);
    if (pr.loc.uTex) gl.uniform1i(pr.loc.uTex, 0);
    if (pr.loc.uRes) gl.uniform2f(pr.loc.uRes, canvas.width, canvas.height);
    if (pr.loc.uCrop) gl.uniform4f(pr.loc.uCrop, 0, 0, 1, 1);
    if (pr.loc.uTime) gl.uniform1f(pr.loc.uTime, time);
    const P = params || [];
    for (let i = 0; i < 4; i++){
      if (pr.loc.uP[i]) gl.uniform1f(pr.loc.uP[i], P[i] === undefined ? 0 : P[i]);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    return true;
  }

  return {
    canvas, gl, render, setImage,
    error: id => errs[id],
    check: id => !!program(id),
    image: () => lastTexSrc
  };
}

g.TechGL = { make: makeRenderer };
})(window);
