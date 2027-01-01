/**
 * A phone path traced in a fragment shader, without any library. Shapes are signed distance fields; each sample jitters
 * the pixel, the lens and the shutter, so antialiasing, depth of field and motion blur come out of one average.
 * Lengths are centimetres. Compared with the same shot in Blender Cycles: sharper screen, livelier glass, faster.
 */
const VERTEX = `#version 300 es
in vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }`;
const TRACE = `#version 300 es
precision highp float; precision highp int;
#define PHONES 2
uniform vec2 size; uniform int pass; uniform int seed; uniform int phones;
uniform vec3 eye[2], look[2]; uniform vec2 lens[2];           // shutter open and close; x = focus distance, y = aperture radius
uniform vec3 place[4]; uniform vec3 turn[4];                   // two per phone: open, close (x = pitch, z = yaw)
uniform vec3 lightAt[3], lightTo[3], lightColor[3]; uniform vec2 lightSize[3]; uniform float power[3]; uniform float card; uniform float screenOn[2];
uniform sampler2D screenA, screenB;
out vec4 result;
const float PI=3.14159265;
const float W=3.61, H=7.316, T=.39, R=1.12, E=.15;
uint state; 
uint next(){ state=state*747796405u+2891336453u; uint w=((state>>((state>>28u)+4u))^state)*277803737u; return (w>>22u)^w; }
float rnd(){ return float(next())/4294967296.; }
mat3 rotation(vec3 a){ float cx=cos(a.x),sx=sin(a.x),cz=cos(a.z),sz=sin(a.z); return mat3(cz,sz,0., -sz*cx,cz*cx,sx, sz*sx,-cz*sx,cx); }
float rounded(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return min(max(q.x,q.y),0.)+length(max(q,0.))-r; }
float box(vec3 p,vec3 b,float r){ vec3 q=abs(p)-b+r; return min(max(q.x,max(q.y,q.z)),0.)+length(max(q,0.))-r; }
float body(vec3 p){
  float flat2=rounded(p.xz,vec2(W,H),R); vec2 q=vec2(flat2,abs(p.y)-T)+E;
  float d=min(max(q.x,q.y),0.)+length(max(q,0.))-E;
  d=min(d,box(p-vec3(W+.015,0.,3.1),vec3(.035,.12,.5),.03)); d=min(d,box(p-vec3(W+.015,0.,1.),vec3(.035,.12,1.),.03));
  return d;
}
vec3 normalAt(vec3 p){ vec2 e=vec2(.0008,-.0008); return normalize(e.xyy*body(p+e.xyy)+e.yyx*body(p+e.yyx)+e.yxy*body(p+e.yxy)+e.xxx*body(p+e.xxx)); }
struct Hit{ float t; vec3 p,n,local,localN; int id; };
bool slab(vec3 o,vec3 d,vec3 b,out vec2 range){ vec3 m=1./d,n=m*o,k=abs(m)*b,t1=-n-k,t2=-n+k; range=vec2(max(max(t1.x,t1.y),t1.z),min(min(t2.x,t2.y),t2.z)); return range.x<=range.y&&range.y>0.; }
Hit trace(vec3 o,vec3 d,float shutter,int skip){
  Hit best; best.t=1e9; best.id=-1;
  for(int i=0;i<phones;i++){ 
    mat3 m=rotation(mix(turn[i*2],turn[i*2+1],shutter)); vec3 at=mix(place[i*2],place[i*2+1],shutter), lo=(o-at)*m, ld=d*m; vec2 range;
    if(!slab(lo,ld,vec3(W+.06,T+.01,H+.01),range)) continue;
    float t=max(range.x,0.)+(i==skip?.02:0.); 
    for(int k=0;k<90;k++){ float s=body(lo+ld*t); if(s<.0004){ if(t<best.t){ best.t=t; best.id=i; best.local=lo+ld*t; best.localN=normalAt(best.local); best.p=o+d*t; best.n=m*best.localN; } break; } t+=s; if(t>range.y) break; }
  }
  return best;
}
// Light rectangles and the tall soft card, as seen along a ray. chance is how likely the surface was to send the ray
// that way; it is weighed against picking the light itself, so that bright narrow lights stay free of grain.
vec3 lights(vec3 o,vec3 d,float chance){
  vec3 sum=vec3(.0004,.0006,.001);
  for(int i=0;i<3;i++){ vec3 n=normalize(lightTo[i]-lightAt[i]); float c=dot(d,n); if(c>-1e-4) continue; float t=dot(lightAt[i]-o,n)/c; if(t<0.) continue;
    vec3 u=normalize(cross(n,vec3(0,0,1))),v=cross(u,n),q=o+d*t-lightAt[i];
    if(abs(dot(q,u))<lightSize[i].x*.5&&abs(dot(q,v))<lightSize[i].y*.5){ float picked=t*t/(-c*lightSize[i].x*lightSize[i].y*3.); sum+=lightColor[i]*power[i]*(chance<0.?1.:chance*chance/(chance*chance+picked*picked)); } }
  if(d.x<-1e-4){ float t=(-46.-o.x)/d.x; vec3 q=o+d*t-vec3(-46.,-14.,14.); float a=.2443; vec2 s=vec2(cos(a)*q.y+sin(a)*q.z,-sin(a)*q.y+cos(a)*q.z); if(abs(s.x)<37.&&abs(s.y)<35.) sum+=vec3(.62,.78,1.)*card*smoothstep(.30,.95,s.y/70.+.5); }
  return sum;
}
vec3 halfway(vec3 v,float a){ // GGX, visible normals
  vec3 h=normalize(vec3(a*v.x,a*v.y,v.z)); float l=h.x*h.x+h.y*h.y; vec3 t1=l>0.?vec3(-h.y,h.x,0.)/sqrt(l):vec3(1,0,0),t2=cross(h,t1); float r=sqrt(rnd()),f=2.*PI*rnd(),x=r*cos(f),y=r*sin(f),s=.5*(1.+h.z); y=(1.-s)*sqrt(1.-x*x)+s*y;
  vec3 n=x*t1+y*t2+sqrt(max(0.,1.-x*x-y*y))*h; return normalize(vec3(a*n.x,a*n.y,max(0.,n.z)));
}
float facets(float c,float a){ float k=c*c*(a*a-1.)+1.; return a*a/(PI*k*k); }
float smith(float c,float a){ return 2.*c/(c+sqrt(a*a+(1.-a*a)*c*c)); }
void main(){
  state=uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u+uint(pass)*26699u+uint(seed)*3571u+1u; next(); next();
  float shutter=rnd(); vec2 jitter=vec2(rnd(),rnd()); jitter=mix(vec2(-.6),vec2(.6),jitter);
  vec2 uv=(gl_FragCoord.xy+jitter-size*.5)/size.x*36./85.;
  vec3 from=mix(eye[0],eye[1],shutter),to=mix(look[0],look[1],shutter),f=normalize(to-from),r=normalize(cross(f,vec3(0,0,1))),u=cross(r,f);
  vec2 focus=mix(lens[0],lens[1],shutter); float ra=sqrt(rnd())*focus.y,an=2.*PI*rnd(); vec3 target=from+(f+r*uv.x+u*uv.y)*focus.x; vec3 o=from+(r*cos(an)+u*sin(an))*ra,d=normalize(target-o);
  vec3 color=vec3(0.),weight=vec3(1.); float alpha=0.,chance=-1.; int skip=-1;
  for(int bounce=0;bounce<3;bounce++){
    Hit h=trace(o,d,shutter,skip);
    if(h.id<0){ if(bounce>0) color+=weight*lights(o,d,chance); break; }
    if(bounce==0) alpha=1.;
    float edge=rounded(h.local.xz,vec2(W,H),R); bool front=h.localN.y<-.5&&edge<-.135, seam=h.localN.y<-.3&&edge<-.112&&edge>-.142;
    float rough; vec3 f0; bool metal=true;
    if(seam){ break; }
    if(front){
      vec2 at=(h.local.xz+vec2(3.48,7.186))/vec2(6.96,14.372); vec3 c=(h.id==0?textureLod(screenA,at,0.):textureLod(screenB,at,0.)).rgb; c=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));
      color+=weight*c*screenOn[h.id]; rough=.035; f0=vec3(.04); metal=false;
    } else if(h.localN.y>.9){ rough=.32; f0=vec3(.04); metal=false; }
    else { rough=.26; f0=vec3(.30,.31,.335); if(abs(abs(h.local.z)-5.35)<.045&&abs(h.localN.x)>.5){ f0=vec3(.05); rough=.45; metal=false; } }
    float a=max(rough*rough,.0012); vec3 n=h.n,t=normalize(cross(n,abs(n.z)>.9?vec3(1,0,0):vec3(0,0,1))),b=cross(n,t),v=vec3(dot(-d,t),dot(-d,b),dot(-d,n)); v.z=max(v.z,1e-3);
    if(a>.01){ // one light picked at random, one point on it
      int i=int(rnd()*2.9999); vec3 ln=normalize(lightTo[i]-lightAt[i]),lu=normalize(cross(ln,vec3(0,0,1))),lv=cross(lu,ln),q=lightAt[i]+lu*(rnd()-.5)*lightSize[i].x+lv*(rnd()-.5)*lightSize[i].y-h.p; float t2=dot(q,q); vec3 w=q/sqrt(t2); float cl=-dot(w,ln); vec3 l=vec3(dot(w,t),dot(w,b),dot(w,n));
      if(cl>0.&&l.z>0.){ vec3 m=normalize(v+l); float gv=smith(v.z,a),spec=facets(m.z,a)*gv/(4.*v.z),pick=t2/(cl*lightSize[i].x*lightSize[i].y*3.); color+=weight*(f0+(1.-f0)*pow(1.-max(dot(v,m),0.),5.))*spec*smith(l.z,a)*lightColor[i]*power[i]/pick*(pick*pick/(pick*pick+spec*spec)); }
    }
    vec3 m=halfway(v,a),l=reflect(-v,m); if(l.z<=0.) break;
    vec3 fresnel=f0+(1.-f0)*pow(1.-max(dot(v,m),0.),5.); weight*=fresnel*smith(l.z,a);
    chance=a>.01?facets(m.z,a)*smith(v.z,a)/(4.*v.z):-1.;
    d=normalize(t*l.x+b*l.y+n*l.z); o=h.p+n*.002; skip=h.id;
    if(max(weight.x,max(weight.y,weight.z))<.002) break;
  }
  result=vec4(min(color,vec3(24.)),alpha);
}`;
const SHOW = `#version 300 es
precision highp float; uniform sampler2D sum; uniform float count; uniform float seed; out vec4 result;
float noise(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){ vec4 c=texelFetch(sum,ivec2(gl_FragCoord.xy),0)/count; vec3 v=clamp(c.rgb/max(c.a,1e-4),0.,1.); v=mix(v*12.92,1.055*pow(v,vec3(1./2.4))-.055,step(.0031308,v)); float d=(noise(gl_FragCoord.xy+seed*7.13)+noise(gl_FragCoord.xy+seed*3.71+91.7)-1.)/255.; result=clamp(vec4(v*c.a,c.a)+d*step(.0005,c.a),0.,1.); result.rgb=min(result.rgb,result.aaa); }`;

const smooth = (x) => { const v = Math.max(0, Math.min(1, x)); return v * v * v * (v * (v * 6 - 15) + 10); };
const lerp = (a, b, x) => a + (b - a) * x, span = (f, a, b) => smooth((f - a) / (b - a)), rad = Math.PI / 180;
const outExpo = (x) => { const v = Math.max(0, Math.min(1, x)); return v >= 1 ? 1 : (1 - 2 ** (-10 * v)) / (1 - 2 ** -10); };
/** Camera, phones and lights, frame by frame at 60 a second. */
export const POSES = {
  reveal(f) {
    const pull = span(f, 66, 226), yaw = lerp(-74, -24, span(f, 48, 250)) + lerp(0, 7, smooth(f / 450));
    const distance = Math.exp(lerp(Math.log(13), Math.log(71), pull)) - 2.2 * smooth(Math.max(0, f - 226) / 226), look = [lerp(.3, -6.7, pull), 0, lerp(5.6, -.1, pull)], sweep = f / 150;
    return { look, eye: [look[0] + lerp(.8, 0, pull), look[1] - distance, look[2] + lerp(1.6, 1.2, pull)], focus: distance - lerp(3.2, .4, pull), stop: lerp(4, 7, pull),
      phones: [{ at: [0, 0, 0], turn: [lerp(0, -3, pull) * rad, 0, yaw * rad], on: outExpo((f - 186) / 46) }],
      lights: [{ at: [lerp(-26, 14, smooth(sweep)), lerp(-16, -13, sweep), lerp(12, 5, sweep)], to: [0, 0, 2], power: 5200 * smooth(f / 26) * lerp(1, .42, pull) }, { at: [17, 13, 3], to: [0, 0, 0], power: lerp(300, 5200, span(f, 60, 206)) }, { at: [-9, -10, 26], to: [0, 0, 0], power: 1500 * span(f, 80, 214) }],
      card: 1.15 * span(f, 24, 120) * lerp(1, .22, span(f, 184, 236)) };
  },
  pair(f) {
    const part = span(f, 24, 128), drift = smooth(f / 330), distance = lerp(68, 61, drift), look = [0, 0, 4.1];
    return { look, eye: [lerp(-1.5, 1.5, drift), -distance, 5.6], focus: distance, stop: 8,
      phones: [{ at: [lerp(0, -5, part), lerp(0, .6, part), 0], turn: [-2 * rad, 0, (lerp(0, 17, part) + 3 * drift) * rad], on: 1 }, { at: [lerp(0, 5, part), lerp(.9, .6, part), 0], turn: [-2 * rad, 0, (lerp(0, -17, part) - 3 * drift) * rad], on: span(f, 40, 120) }],
      lights: [{ at: [lerp(-30, -22, drift), -14, 12], to: [-3, 0, 1], power: 2600 }, { at: [24, 12, 4], to: [3, 0, 0], power: 6500 }, { at: [0, -8, 28], to: [0, 0, 0], power: 1500 }], card: .16 };
  },
};
const LIGHTS = [{ size: [1.6, 26], color: [1, .985, .96] }, { size: [3, 30], color: [.36, .62, 1] }, { size: [30, 14], color: [.8, .89, 1] }];

export async function createPhone(canvas, shot, pictures) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl.getExtension('EXT_color_buffer_float')) throw Error('no float targets');
  (window.contexts ??= []).push(gl);
  const program = (fragment) => { const p = gl.createProgram(); for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); } gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); return p; };
  const tracer = program(TRACE), show = program(SHOW), buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const target = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, target); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, canvas.width, canvas.height); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  const frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0); gl.getExtension('EXT_float_blend');
  for (const [unit, url] of pictures.entries()) { const image = new Image(); image.src = url; await image.decode(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
  const at = (name) => gl.getUniformLocation(tracer, name), watt = 1 / (Math.PI * 4);
  return (f, samples = 192) => {
    const open = POSES[shot](f - .25), close = POSES[shot](f + .25), now = POSES[shot](f);
    gl.useProgram(tracer); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform2f(at('size'), canvas.width, canvas.height); gl.uniform1i(at('seed'), Math.round(f)); gl.uniform1i(at('phones'), now.phones.length); gl.uniform1i(at('screenA'), 0); gl.uniform1i(at('screenB'), pictures.length > 1 ? 1 : 0);
    gl.uniform3fv(at('eye'), [...open.eye, ...close.eye]); gl.uniform3fv(at('look'), [...open.look, ...close.look]); gl.uniform2fv(at('lens'), [open.focus, 8.5 / open.stop / 2, close.focus, 8.5 / close.stop / 2]);
    const pair = (key) => [0, 1].flatMap((i) => [open, close].flatMap((pose) => (pose.phones[i] ?? pose.phones[0])[key])); gl.uniform3fv(at('place'), pair('at')); gl.uniform3fv(at('turn'), pair('turn')); gl.uniform1fv(at('screenOn'), [now.phones[0].on, now.phones[1]?.on ?? 0]);
    gl.uniform3fv(at('lightAt'), now.lights.flatMap((l) => l.at)); gl.uniform3fv(at('lightTo'), now.lights.flatMap((l) => l.to)); gl.uniform3fv(at('lightColor'), LIGHTS.flatMap((l) => l.color)); gl.uniform2fv(at('lightSize'), LIGHTS.flatMap((l) => l.size)); gl.uniform1fv(at('power'), now.lights.map((l, i) => l.power * watt / (LIGHTS[i].size[0] * LIGHTS[i].size[1]) * Math.PI)); gl.uniform1f(at('card'), now.card);
    for (let i = 0; i < samples; i++) { gl.uniform1i(at('pass'), i); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(show); gl.uniform1i(gl.getUniformLocation(show, 'sum'), 2); gl.uniform1f(gl.getUniformLocation(show, 'count'), samples); gl.uniform1f(gl.getUniformLocation(show, 'seed'), Math.round(f) % 97); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish();
  };
}
