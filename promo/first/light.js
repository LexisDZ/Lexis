/** Points of light, added on top of everything. x, y and size in film pixels. */
export function createLight(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true, antialias: false }), LIMIT = 90000, K = devicePixelRatio; (window.contexts ??= []).push(gl); canvas.width *= K; canvas.height *= K; canvas.style.width = '1920px'; canvas.style.height = '1080px'; gl.viewport(0, 0, canvas.width, canvas.height);
  // Drawn as squares: a graphics card does not draw points larger than some limit, and at 4K the wide glows would pass it.
  const MOST = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1];
  const make = (kind, text) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
  // A floor of fine noise, a level or two bright: without it, slow gradients in the dark break into steps once compressed.
  const floor = gl.createProgram();
  gl.attachShader(floor, make(gl.VERTEX_SHADER, `#version 300 es
  void main(){ gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.); }`));
  gl.attachShader(floor, make(gl.FRAGMENT_SHADER, `#version 300 es
  precision highp float; uniform float seed; out vec4 result;
  float noise(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  void main(){ float a=noise(gl_FragCoord.xy+seed*17.31),b=noise(gl_FragCoord.yx+seed*5.77+311.); result=vec4(vec3((a+b)*1.9/255.),1.); }`));
  gl.linkProgram(floor);
  const program = gl.createProgram();
  gl.attachShader(program, make(gl.VERTEX_SHADER, `#version 300 es
  layout(location=0) in vec3 at; layout(location=1) in vec4 tint; out vec4 color; out float big; out vec2 spot; uniform float most;
  void main(){ spot=vec2(gl_VertexID&1,gl_VertexID>>1); vec2 p=at.xy+(spot-.5)*min(at.z,most); gl_Position=vec4(p.x/960.-1.,1.-p.y/540.,0.,1.); color=tint; big=at.z; }`));
  gl.attachShader(program, make(gl.FRAGMENT_SHADER, `#version 300 es
  precision highp float; in vec4 color; in float big; in vec2 spot; out vec4 result;
  float grain(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453)-.5; }
  void main(){ float r=length(spot-.5)*2.; if(r>1.) discard; float edge=1.-r; float glow=big>60.?pow(edge,2.6):exp(-r*r*4.2)*smoothstep(1.,.7,r); vec3 c=color.rgb*color.a*glow; if(big>60.) c+=grain(gl_FragCoord.xy)/255.*step(.002,glow*color.a); result=vec4(max(c,0.),1.); }`));
  gl.linkProgram(program); gl.useProgram(program);
  const data = new Float32Array(LIMIT * 7), buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12); gl.vertexAttribDivisor(0, 1); gl.vertexAttribDivisor(1, 1); gl.uniform1f(gl.getUniformLocation(program, 'most'), MOST); console.log('largest point', MOST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  let count = 0;
  const light = {
    clear() { count = 0; },
    add(x, y, size, r, g, b, a) { if (count >= LIMIT || a <= .002 || size < .3) return; if (size < 1) { a *= size * size; size = 1; } data.set([x, y, size, r, g, b, a], count++ * 7); },
    draw(seed) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(floor); gl.uniform1f(gl.getUniformLocation(floor, 'seed'), seed % 211); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.useProgram(program); if (count) { gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * 7); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); } gl.finish(); },
    /** The memory of the agent: a small white core in a wide blue glow, with motes around it. */
    orb(x, y, scale, power, t) {
      if (power <= .002) return;
      const breath = 1 + .05 * Math.sin(t * 2.1);
      light.add(x, y, 1500 * scale, .05, .16, .46, .34 * power * breath); light.add(x, y, 560 * scale, .12, .36, .95, .42 * power * breath); light.add(x, y, 190 * scale, .42, .68, 1, .62 * power); light.add(x, y, 58 * scale, .9, .96, 1, .95 * power); light.add(x, y, 22 * scale, 1, 1, 1, power);
      for (let i = 0; i < 70; i++) { const seed = Math.sin(i * 91.7) * 43758.5, u = seed - Math.floor(seed), v = (u * 7919) % 1, a = i * 2.399 + t * (.25 + u * .7) * (i % 2 ? 1 : -1), r = scale * (46 + 190 * v * (.8 + .2 * Math.sin(t * 1.3 + i))); light.add(x + Math.cos(a) * r, y + Math.sin(a) * r * (.5 + .5 * u), 2 + 3.4 * u, .55, .78, 1, power * (.25 + .6 * v) * (.6 + .4 * Math.sin(t * 3 + i))); }
    },
  };
  return light;
}
