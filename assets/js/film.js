/* Scroll film: four image-sequence scenes on one WebGL plane.
   Frames arrive as data URIs from assets/film/sN.js (so WebGL can read them even when the page is opened from disk).
   Scene changes are a noise dissolve with a warm turmeric edge. Nothing shakes. */
window.FILMDATA = window.FILMDATA || {};
function makeFilm(canvas, reduce){
  var stub = {draw:function(){}, ready:false};
  if(reduce || !canvas) return stub;
  var gl = canvas.getContext('webgl', {alpha:false, antialias:false, premultipliedAlpha:false, preserveDrawingBuffer:false, powerPreference:'high-performance'});
  if(!gl) return stub;

  var KEYS = ['s1','s2','s3','s4'];
  var phone = Math.min(screen.width, screen.height) < 560;
  var scenes = KEYS.map(function(){ return {imgs:null, n:0, w:16, h:9, fx:.5, fy:.5}; });

  /* load each scene's frame bundle one after another: scene one first */
  var qi = 0;
  function loadNext(){
    if(qi >= KEYS.length) return;
    var k = KEYS[qi], idx = qi; qi++;
    var tag = document.createElement('script');
    tag.src = 'assets/film/'+k+'.js';
    tag.onload = function(){
      var d = window.FILMDATA[k];
      if(d){
        var fr = d.frames;
        if(phone && fr.length > 40) fr = fr.filter(function(_,i){ return i%2===0; });   /* phones: half the frames, half the memory */
        var sc = scenes[idx]; sc.w = d.w; sc.h = d.h; sc.fx = d.fx==null?.5:d.fx; sc.fy = d.fy==null?.5:d.fy;
        sc.imgs = fr.map(function(src){ var im = new Image(); im.decoding = 'async'; im.src = src; if(!phone && im.decode) im.decode().catch(function(){}); return im; });
        sc.n = sc.imgs.length;
        delete window.FILMDATA[k];
      }
      setTimeout(loadNext, 60);
    };
    tag.onerror = function(){ setTimeout(loadNext, 60); };
    document.body.appendChild(tag);
  }
  if(document.readyState === 'complete') loadNext(); else window.addEventListener('load', loadNext);

  var VS = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  var FS = [
  'precision mediump float;',
  'varying vec2 v;uniform sampler2D A,B;uniform vec2 res,sA,sB,fA,fB;uniform float m,t,vel,zA,zB,has;uniform vec2 ms;',
  'float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}',
  'float n2(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}',
  'float fbm(vec2 q){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(q);q*=2.03;a*=.5;}return s;}',
  'vec2 cover(vec2 uv,vec2 img,vec2 foc,float z){float rs=res.x/res.y,ri=img.x/img.y;vec2 s=rs>ri?vec2(1.,ri/rs):vec2(rs/ri,1.);s/=z;vec2 o=(1.-s)*foc;return o+uv*s;}',
  'vec3 tap(sampler2D T,vec2 uv,float k){vec2 d=vec2(k,0.);return vec3(texture2D(T,uv+d).r,texture2D(T,uv).g,texture2D(T,uv-d).b);}',
  'void main(){',
  ' vec2 uv=v+ms*.006;',
  ' float k=clamp(vel,-1.,1.)*.006;',
  ' vec3 a=tap(A,cover(uv,sA,fA,zA),k);',
  ' vec3 b=tap(B,cover(uv,sB,fB,zB),k);',
  ' vec2 q=v*vec2(res.x/res.y,1.)*2.2;',
  ' float n=fbm(q+vec2(t*.02,-t*.015));',
  ' float e=m*1.25-.12;',
  ' float d=n-e;',
  ' float w=1.-smoothstep(-.035,.035,d);',
  ' float band=(1.-smoothstep(0.,.045,abs(d)))*step(.002,m)*step(m,.998);',
  ' vec3 c=mix(a,b,w);',
  ' c=mix(c,c*.55,(1.-smoothstep(0.,.16,d))*(1.-w)*step(.002,m));',
  ' c+=vec3(.95,.62,.2)*band*.5*(.35+dot(c,vec3(.33)));',
  ' vec2 vc=v-.5;c*=1.-dot(vc,vc)*.55;',
  ' c+=(h(v*res+fract(t)*91.)-.5)*.045;',
  ' gl_FragColor=vec4(c*has,1.);',
  '}'].join('\n');

  function sh(type, src){ var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)){ console.warn(gl.getShaderInfoLog(s)); return null; } return s; }
  var vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
  if(!vs || !fs) return stub;
  var pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
  if(!gl.getProgramParameter(pr, gl.LINK_STATUS)) return stub;
  gl.useProgram(pr);
  var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  var U = {}; ['A','B','res','sA','sB','fA','fB','m','t','vel','zA','zB','has','ms'].forEach(function(n){ U[n] = gl.getUniformLocation(pr, n); });
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  function tex(unit){ var tx = gl.createTexture(); gl.activeTexture(gl.TEXTURE0+unit); gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([11,21,16]));
    return {tx:tx, unit:unit, img:null}; }
  var TA = tex(0), TB = tex(1);
  gl.uniform1i(U.A, 0); gl.uniform1i(U.B, 1);
  function bindImg(T, im){
    if(!im || T.img === im) return T.img === im;
    if(!im.complete || !im.naturalWidth) return false;
    gl.activeTexture(gl.TEXTURE0+T.unit); gl.bindTexture(gl.TEXTURE_2D, T.tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
    T.img = im; return true;
  }
  /* nearest decoded frame to the one asked for, so a slow decode never shows black */
  function pick(sc, f){
    if(!sc.imgs) return null;
    for(var d=0; d<sc.n; d++){
      var a = sc.imgs[f-d], b = sc.imgs[f+d];
      if(a && a.complete && a.naturalWidth) return a;
      if(b && b.complete && b.naturalWidth) return b;
    }
    return null;
  }

  /* size once to the large viewport; only refit on width change or a big height change (iOS bar toggles must not reallocate) */
  var cw = 0, ch = 0;
  function fit(){
    var dpr = Math.min(window.devicePixelRatio||1, phone ? 1.5 : 1.75);
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if(w === cw && Math.abs(h-ch) < ch*.15) return;
    cw = w; ch = h; canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  window.addEventListener('resize', fit);
  var mx = 0, my = 0, tmx = 0, tmy = 0;
  if(!phone) window.addEventListener('pointermove', function(e){ tmx = e.clientX/innerWidth-.5; tmy = .5-e.clientY/innerHeight; }, {passive:true});

  var D = .2;              /* dissolve width, in scenes */
  var t0 = performance.now(), live = false, hasV = 0;
  function local(sp, i){ return Math.max(0, Math.min(1, (sp - i + D/2) / (1 + D))); }
  function frameOf(sc, lf){ return Math.round(lf * (sc.n - 1)); }

  return {
    ready: true, scenes: scenes,
    draw: function(sp, vel){
      fit();
      var ia = Math.max(0, Math.min(3, Math.floor(sp))), ib = ia, m = 0;
      for(var k=1; k<4; k++){ if(Math.abs(sp-k) < D/2){ ia = k-1; ib = k; m = (sp-(k-D/2))/D; } }
      var A = scenes[ia], B = scenes[ib];
      var la = local(sp, ia), lb = local(sp, ib);
      var imA = pick(A, frameOf(A, la)), imB = pick(B, frameOf(B, lb));
      bindImg(TA, imA); if(ib !== ia) bindImg(TB, imB || imA); else bindImg(TB, imA);
      var ok = !!TA.img;
      hasV += ((ok?1:0) - hasV) * .08;
      if(ok && !live){ live = true; canvas.classList.add('live'); }
      mx += (tmx-mx)*.05; my += (tmy-my)*.05;
      gl.uniform2f(U.res, canvas.width, canvas.height);
      gl.uniform2f(U.sA, A.w, A.h); gl.uniform2f(U.sB, (ib!==ia?B:A).w, (ib!==ia?B:A).h);
      var portrait = canvas.width < canvas.height;
      gl.uniform2f(U.fA, portrait?A.fx:.5, A.fy); gl.uniform2f(U.fB, portrait?B.fx:.5, B.fy);
      gl.uniform1f(U.zA, 1.03 + la*(A.n>1?.05:.2)); gl.uniform1f(U.zB, 1.03 + lb*(B.n>1?.05:.2));   /* a still scene gets a deeper push so it still travels */   /* a slow push-in on top of the clip's own move */
      gl.uniform1f(U.m, m); gl.uniform1f(U.t, (performance.now()-t0)/1000); gl.uniform1f(U.vel, vel*12);
      gl.uniform1f(U.has, hasV); gl.uniform2f(U.ms, mx, my);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  };
}
