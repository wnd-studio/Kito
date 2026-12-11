// Bonequinho da Saúde: o Kito em 3D, desenhado por um shader (WebGL), sem bibliotecas.
// O canvas é criado uma vez e reaproveitado, porque a tela é redesenhada a cada atualização.
(() => {
  const SHADER = [
    'precision highp float;',
    'uniform vec2 R; uniform float A,H,K,T,J,B;',
    'float box(vec3 p, vec3 b, float r){ vec3 q=abs(p)-b+r; return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0)-r; }',
    'float ell(vec3 p, vec3 r){ float a=length(p/r); float b=length(p/(r*r)); return a*(a-1.0)/b; }',
    'float cap(vec3 p, vec3 a, vec3 b, float r){ vec3 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h)-r; }',
    'float smin(float a,float b,float k){ float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0); return mix(b,a,h)-k*h*(1.0-h); }',
    'float hw(){ return 0.40*(1.0+0.26*K); }',
    'float hh(){ return 0.30*pow(H,1.5)*(1.0+0.24*max(K,0.0)); }',
    'float hd(){ return 0.24*(1.0+0.5*K); }',
    'float cy(){ return 0.10+hh()+J; }',
    'float tri(vec2 p, vec2 a, vec2 b, vec2 c){ vec2 e0=b-a,e1=c-b,e2=a-c,v0=p-a,v1=p-b,v2=p-c; vec2 q0=v0-e0*clamp(dot(v0,e0)/dot(e0,e0),0.0,1.0); vec2 q1=v1-e1*clamp(dot(v1,e1)/dot(e1,e1),0.0,1.0); vec2 q2=v2-e2*clamp(dot(v2,e2)/dot(e2,e2),0.0,1.0); float s=sign(e0.x*e2.y-e0.y*e2.x); vec2 d=min(min(vec2(dot(q0,q0),s*(v0.x*e0.y-v0.y*e0.x)),vec2(dot(q1,q1),s*(v1.x*e1.y-v1.y*e1.x))),vec2(dot(q2,q2),s*(v2.x*e2.y-v2.y*e2.x))); return -sqrt(d.x)*sign(d.y); }',
    'float rbox(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return min(max(q.x,q.y),0.0)+length(max(q,0.0))-r; }',
    'float ext(float d2, float z, float dz, float r){ vec2 e=vec2(d2+r, abs(z)-dz+r); return min(max(e.x,e.y),0.0)+length(max(e,0.0))-r; }',
    'float map(vec3 p){',
    ' float w=hw(), h=hh(), d=hd(), br=1.0+0.012*sin(T*2.2);',
    ' vec3 q=p-vec3(0.0,cy(),0.0); q.y/=br; q.x*=br;',
    ' float belly=max(0.0,K)*0.16*exp(-pow((q.y+h*0.35)/(h*0.7),2.0));',
    ' vec3 qb=q; qb.x*=1.0/(1.0+belly*0.7); qb.z*=1.0/(1.0+belly);',
    ' float body=box(qb,vec3(w,h,d),min(min(w,h),d)*(0.62+0.25*max(0.0,K)*0.5));',
    ' float el=ext(rbox(q.xy-vec2(-w*0.50,h-0.025), vec2(w*0.23,0.14), 0.04), q.z, d*0.52, 0.04);',
    ' float er=ext(tri(q.xy, vec2(w*0.12,h-0.08), vec2(w*0.925,h-0.14), vec2(w*0.93,h+0.19))-0.022, q.z, d*0.52, 0.04);',
    ' body=smin(body,el,0.035); body=smin(body,er,0.035);',
    ' vec3 s=vec3(abs(q.x),q.y,q.z);',
    ' float arm=cap(s,vec3(w*0.93,-h*0.02,0.03),vec3(w+0.045,-h*0.42,0.08),0.054+0.022*max(K,-0.1));',
    ' body=smin(body,arm,0.032);',
    ' vec3 f=p-vec3(0.0,J*0.85,0.0); f.x=abs(f.x);',
    ' float foot=ell(f-vec3(w*0.46,0.064,0.06),vec3(0.11+0.03*K,0.076,0.155));',
    ' return smin(body,foot,0.045); }',
    'float seg(vec2 p, vec2 a, vec2 b, float r){ vec2 pa=p-a, ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0))-r; }',
    'float rr(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r; }',
    'vec3 rot(vec3 v){ float c=cos(A), s=sin(A); return vec3(c*v.x-s*v.z, v.y, s*v.x+c*v.z); }',
    'void main(){',
    ' float scale=R.x/640.0*430.0; vec2 uv=(gl_FragCoord.xy-vec2(R.x*0.5,R.x/640.0*96.0))/scale;',
    ' vec3 ro=vec3(uv.x, uv.y+0.54, 3.0), rd=normalize(vec3(0.0,-0.18,-1.0));',
    ' vec3 o=rot(ro), v=rot(rd);',
    ' float t=1.8, hit=0.0, near=1.0, tn=t;',
    ' for(int i=0;i<130;i++){ float d=map(o+v*t); if(d<near){near=d; tn=t;} if(d<0.0008){hit=1.0; break;} t+=d*0.75; if(t>4.6) break; }',
    ' float px=1.2/scale; float al=hit>0.5?1.0:clamp(1.0-near/px,0.0,1.0);',
    ' if(hit<0.5) t=tn;',
    ' vec4 bg=vec4(0.0);',
    ' float tg=-ro.y/rd.y; if(tg>0.0){ vec3 g=ro+rd*tg; vec2 e=vec2(g.x/(hw()*1.55), g.z/(hd()*1.7)); float sh=exp(-dot(e,e)*1.6)*(0.62-J*2.0); float ring=smoothstep(0.012,0.0,abs(length(g.xz*vec2(1.0,1.0))-0.70))*0.28; bg=vec4(vec3(0.85,1.0,0.26)*ring, sh+ring); }',
    ' if(al<=0.0){ gl_FragColor=bg; return; }',
    ' vec3 p=o+v*t; vec2 e=vec2(0.0015,-0.0015);',
    ' vec3 n=normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));',
    ' vec3 L=normalize(rot(vec3(-0.55,0.7,0.65)));',
    ' float dif=clamp(dot(n,L)*0.6+0.4,0.0,1.0);',
    ' float ao=clamp(0.35+map(p+n*0.09)/0.09*0.65,0.0,1.0);',
    ' vec3 col=mix(vec3(0.36,0.47,0.05), vec3(0.86,1.0,0.30), pow(dif,1.25));',
    ' col*=mix(0.72,1.0,ao);',
    ' col+=pow(clamp(dot(reflect(v,n),L),0.0,1.0),18.0)*0.28;',
    ' col+=vec3(0.5,0.65,0.2)*pow(1.0-clamp(dot(n,-v),0.0,1.0),3.0)*0.45;',
    ' float w=hw(), h=hh(); vec2 f=vec2(p.x, p.y-cy());',
    ' if(p.z>0.0 && n.z>0.1){ float m=1.0; float open=1.0-0.88*B;',
    '  float ey=rr(f-vec2(-w*0.34,-h*0.06), vec2(0.030,0.082*open), 0.026*open); float mo=rr(f-vec2(w*0.22,-h*0.26), vec2(0.092,0.024), 0.022); m=min(ey,mo);',
    '  col=mix(col, vec3(0.07,0.09,0.05), smoothstep(px,-px,m)); }',
    ' gl_FragColor=vec4(col*al,al)+bg*(1.0-al); }'
  ].join(' ');

  let canvas = null, gl = null, uniforms = null, failed = false;
  let frame = 0, last = 0, drag = null, angle = 0, hop = false, hopStart = 0;
  const target = { h: 1, k: 0 };
  let current = null;
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Altura e peso viram proporções: h estica, k engorda (a partir do índice de massa corporal).
  function set(heightCm, weightKg) {
    target.h = heightCm / 175;
    target.k = Math.max(-0.25, Math.min(1.25, weightKg / Math.pow(heightCm / 100, 2) / 23 - 1));
    start();
  }

  function setup() {
    gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
    if (!gl) return false;
    const compile = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position=vec4(p,0.0,1.0); }'));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    uniforms = {};
    for (const name of ['R', 'A', 'H', 'K', 'T', 'J', 'B']) uniforms[name] = gl.getUniformLocation(program, name);
    return true;
  }

  function create() {
    canvas = document.createElement('canvas');
    canvas.className = 'mascot-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Mascote do Kito em 3D, que muda com a altura e o peso');
    canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, a: angle, moved: false }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      if (Math.abs(e.clientX - drag.x) > 4) drag.moved = true;
      angle = drag.a - (e.clientX - drag.x) * 0.012;
      start();
    });
    const release = () => { if (drag && !drag.moved && !still()) hop = true; drag = null; start(); };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', () => { drag = null; });
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(frame); frame = 0; gl = null; });
    canvas.addEventListener('webglcontextrestored', () => { if (setup()) start(); });
    return setup();
  }

  function draw(ms) {
    frame = 0;
    // Fora da tela Saúde (ou com a janela escondida) o desenho para de vez.
    if (!gl || !canvas.isConnected || document.hidden) return;
    // 30 quadros por segundo bastam e poupam a placa de vídeo.
    if (ms - last >= 32) {
      last = ms;
      const t = ms / 1000, reduced = still();
      if (!current) current = { ...target };
      current.h += (target.h - current.h) * (reduced ? 1 : 0.22);
      current.k += (target.k - current.k) * (reduced ? 1 : 0.22);
      if (!drag) angle += ((reduced ? 0.35 : 0.42 * Math.sin(t * 0.55)) - angle) * (reduced ? 1 : 0.08);
      if (hop && !hopStart) hopStart = t;
      let jump = 0;
      if (hopStart) {
        const u = (t - hopStart) / 0.55;
        if (u >= 1) { hopStart = 0; hop = false; } else jump = Math.sin(u * Math.PI) * 0.12;
      }
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.round(canvas.clientWidth * ratio), height = Math.round(width * 620 / 640);
      if (width && (canvas.width !== width || canvas.height !== height)) { canvas.width = width; canvas.height = height; }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.R, canvas.width, canvas.height);
      gl.uniform1f(uniforms.A, angle);
      gl.uniform1f(uniforms.H, current.h);
      gl.uniform1f(uniforms.K, current.k);
      gl.uniform1f(uniforms.T, reduced ? 0 : t);
      gl.uniform1f(uniforms.J, jump);
      gl.uniform1f(uniforms.B, !reduced && (t % 3.8) > 3.66 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (reduced && !drag) return;
    }
    frame = requestAnimationFrame(draw);
  }

  function start() { if (!frame && gl) frame = requestAnimationFrame(draw); }

  // Coloca o bonequinho no lugar reservado da tela. Sem WebGL, fica a imagem parada.
  function mount(holder, heightCm, weightKg) {
    if (failed) return;
    if (!canvas && !create()) { failed = true; return; }
    holder.replaceChildren(canvas);
    set(heightCm, weightKg);
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden && canvas?.isConnected) start(); });
  window.kitoMascot = { mount, set };
})();
