/* Once-per-visit stellar portrait. The pigment, granulation, flares and
 * spots are artistic; photometry deliberately uses a separate radial model.
 * Compile only near this instrument. No animation loop or live GL context. */
const vertex = `#version 300 es
out vec2 p;
void main() {
  vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0);
  p = gl_Position.xy * (58.0 / 38.0);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 p;
out vec4 colour;

float hash(vec2 v) {
  vec3 h = fract(vec3(v.xyx) * vec3(.1283,.1213,.1347));
  h += dot(h, h.yzx + 19.87);
  return fract((h.x + h.y) * h.z);
}
float noise(vec2 uv) {
  vec2 i = floor(uv), f = fract(uv);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(hash(i),hash(i + vec2(1,0)),f.x);
  float b = mix(hash(i + vec2(0,1)),hash(i + vec2(1,1)),f.x);
  return mix(a,b,f.y);
}
float convection(vec2 q) {
  mat2 rotate = mat2(.80,.60,-.60,.80);
  float v = .52 * noise(q);
  q = 2.1 * rotate * q + vec2(8,3);
  v += .28 * noise(q);
  q = 2.1 * rotate * q + vec2(2,5);
  v += .14 * noise(q);
  return v + .06 * noise(q * 2.2);
}

// Arcing prominences. Local polar coordinates never cross the texture seam.
float arch(vec2 xy, vec2 axis, float reach, float thick) {
  vec2 q = vec2(dot(xy,axis) - 1.006, dot(xy,vec2(-axis.y,axis.x)));
  q.y *= 1.48;
  float shell = abs(length(q) - reach + .015 * noise(q * 115.0));
  return exp(-shell / thick) * smoothstep(-.014,.01,q.x);
}
void main() {
  float r = length(p), edge = max(.001, fwidth(r));
  vec2 unit = p / max(.0001, r);
  vec3 result = vec3(0);
  float opacity = 0.0;
  if (r <= 1.0 + edge) {
    float z = sqrt(max(0.0,1.0-r*r));
    vec2 sphere = (1.72 / (1.0+z)) * mat2(.963,.269,-.269,.963) * p;
    vec2 curl = vec2(noise(sphere*6.0),noise(sphere*8.0 + 27.0))-.5;
    vec2 q = sphere + .09 * curl;
    float flow = convection(q*11.0);
    float cell = convection(q*102.0);
    float granules = smoothstep(.29,.67,cell);
    float threads = 1.0 - smoothstep(.0,.11,abs(convection(q*28.0 + 2.2*flow)-.46));
    float knots = smoothstep(.62,.91,flow);
    float heat = clamp(.25 + .46 * granules + .29 * flow + .12 * threads, 0.0, 1.0);
    vec3 fire = mix(vec3(.82,.10,.026),vec3(1.1,.84,.43),heat*heat);
    fire += vec3(.42,.37,.30) * (knots + .55*threads) * granules;
    // Warm central continuum with magnetically dark active regions.
    float spots = smoothstep(.68,.79,convection(q*7.6 + 2.0)) * (1.0-smoothstep(.1,.37,abs(abs(sphere.y)-.24)));
    fire *= 1.0 - spots * (.66 + .21*noise(q*40.0));
    fire *= .61 + .72 * pow(z,.6);
    fire += vec3(.91,.30,.11) * exp(-abs(1.0-r) * 99.0);
    result = fire;
    opacity = 1.0 - smoothstep(1.0 - edge,1.0 + edge,r);
  }
  if (r > 1.0 - edge) {
    float h = max(0.0, r-1.0);
    float currents = convection(unit*13.0 + p*3.25);
    float stream = convection(unit*84.0 + p*17.0 + currents);
    float arc = arch(p,vec2(.6,.8),.113,.006)
              + .43 * arch(p,vec2(.6,.8),.101,.009)
              + .72 * arch(p,vec2(-.96,-.28),.079,.008);
    float aura = exp(-h*(14.0 - currents*9.0));
    float rays = exp(-h*(40.0 - currents*30.0)) * smoothstep(.24,.8,stream);
    float veil = (aura*.34 + rays*1.3 + arc*(.51 + rays)) * (1.0 - smoothstep(.29,.52,h));
    float alpha = clamp(veil,0.0,1.0);
    vec3 corona = mix(vec3(.88,.17,.02),vec3(1.0,.68,.34),rays + arc*.35);
    float fill = opacity + (1.0-opacity) * alpha;
    result = mix(corona,result,opacity / max(.0001,fill));
    opacity = fill;
  }
  colour = vec4(clamp(result,0.0,1.0)*opacity,opacity);
}`;

export function paintPhotosphere(target) {
  const size = Math.min(640, Math.max(256, Math.round(target.clientWidth * Math.min(1.65, window.devicePixelRatio || 1))));
  const source = document.createElement('canvas');
  source.width = source.height = size;
  const gl = source.getContext('webgl2', {alpha:true, premultipliedAlpha:true, depth:false, stencil:false, antialias:false, powerPreference:'low-power'});
  if (!gl) return false;
  const program = gl.createProgram();
  const shaders = [];
  try {
    if (!program) return false;
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(kind);
      if (!shader) return false;
      shaders.push(shader);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return false;
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.viewport(0,0,size,size);
    gl.drawArrays(gl.TRIANGLES,0,3);
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) return false;
    target.width = target.height = size;
    const ctx = target.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(source, 0, 0);
    return !gl.isContextLost();
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
    if (program) gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
