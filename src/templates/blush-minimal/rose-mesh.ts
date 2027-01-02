// Each surface grows from the receptacle to a ruffled lip. Inner petals
// wrap tightly and stay upright, while the outer whorls roll out first.
const vertex = `#version 300 es
precision highp float;
uniform float bloom;
uniform vec2 turn;
out vec3 position;
out vec3 petal;

mat2 spin(float a) {
  return mat2(cos(a), sin(a), -sin(a), cos(a));
}
void main() {
  float id = float(gl_InstanceID);
  float layer = (id + 1.) / 42.;
  float seed = sin(id * 73.18);
  float bend = cos(id * 37.29);
  float s = float(gl_VertexID % 33) / 16. - 1.;
  float t = float(gl_VertexID / 33) / 16.;
  float open = smoothstep(.36 - layer * .36, 1.28 - layer * .32, bloom);
  float curl = t*t*t*t;
  float rim = 1. - s*s;
  float edge = .008*sin(9.*s + id) + .005*sin(16.*s + 2.*id) + .003*sin(35.*s+id);
  float spread = .25 + open * (.65 + .14*seed);
  float width = (1.0 + .64*(1.-layer) + .11*bend) * (.48 + .52*sin(t*2.18));
  float theta = id * 2.39996 + s * width + .35*t + seed*.14 + bend*curl*.1;
  float radius = -.004 + layer * (.1 + .40*sin(t*1.72));
  radius += curl * (.017 + layer*.48) * spread * (.407+.593*rim);
  radius += layer * (.111*s + .03*rim + edge*curl + .04*sin(s*5.+id));
  radius += layer*curl*(.041*sin(6.*s+id) + .027*bend);
  radius *= 1. - .45 * (1.-open)*t*t;
  float z = -.49 + t * (.96 - .38*layer + .37*(1.-open)*layer);
  z += (.122*rim + .045*seed + edge*1.38 + .038*s) * t * (.5 + layer);
  z -= (.068 + .19*layer) * curl * open * (.45+.55*rim);
  z += curl*(.045*bend + .026*sin(7.*s+id) - .032*exp(-65.*s*s));
  vec3 p = vec3(radius * vec2(cos(theta),sin(theta)),z);
  p.xy = spin(turn.x) * p.xy;
  p.yz = spin(turn.y) * p.yz;
  position = p;
  petal = vec3(s,t,layer);
  gl_Position = vec4(p.xy*.83, -p.z, 1.-p.z*.17);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 position;
in vec3 petal;
out vec4 color;

void main() {
  vec3 normal = normalize(cross(dFdx(position), dFdy(position)));
  float edge = smoothstep(.84,1.,petal.y);
  float light = dot(normal,normalize(vec3(-.56,.72,.44)));
  float veins = sin(87.*petal.x+sin(petal.y*7.+petal.x*18.)*1.5);
  float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00584)))) - .5;
  float depth = smoothstep(.43,1.,petal.y);
  float value = clamp(.06 + depth*.435 + petal.z*.17 + light*.159 + edge*.154,0.,1.);
  vec3 pigment = mix(vec3(.34,.026,.092),vec3(.90,.37,.39),smoothstep(.16,.72,value));
  pigment = mix(pigment,vec3(1.,.90,.82),smoothstep(.58,1.07,value));
  pigment += .055*pow(1.-abs(normal.z),3.) + veins*.008 + grain*.028;
  color = vec4(pigment,1.);
}`;

// Indexed 32 × 16 petal grid, shared by all 42 petals in one draw call.
export function createRose(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  const triangles = [];
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 32; col++) {
      const i = row * 33 + col;
      triangles.push(i, i + 1, i + 33, i + 33, i + 1, i + 34);
    }
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);
  gl.useProgram(program);
  const bloom = gl.getUniformLocation(program, 'bloom');
  const turn = gl.getUniformLocation(program, 'turn');
  return (progress: number, yaw: number, tilt: number) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(bloom, progress);
    gl.uniform2f(turn, yaw, tilt);
    gl.drawElementsInstanced(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0, 42);
  };
}
