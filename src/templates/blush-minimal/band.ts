import { surface } from './surface';

// A rounded gold band with a broad face, rolled edges and a polished inner wall.
// The camera looks down the Z axis. In the front view the bore spans 59% of the canvas.
const vertex = `#version 300 es
precision highp float;
uniform vec3 pose;
out vec3 point;
out vec3 normal;
out vec2 profile;
mat2 rotate(float angle) {
  return mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
}
void main() {
  float a = float(gl_VertexID % 193) * 6.2831853 / 192.;
  float b = float(gl_VertexID / 193) * 6.2831853 / 48.;
  vec2 radial = vec2(cos(a), sin(a));
  vec2 cs = vec2(cos(b), sin(b));
  profile = sign(cs) * pow(abs(cs), vec2(.50));
  vec3 p = vec3(radial * (.667 + .077 * profile.x), .155 * profile.y);
  vec2 slope = cs * abs(profile) / vec2(.077, .155);
  vec3 n = normalize(vec3(radial * slope.x, slope.y));
  p.xz = rotate(pose.x) * p.xz;
  n.xz = rotate(pose.x) * n.xz;
  p.yz = rotate(pose.y) * p.yz;
  n.yz = rotate(pose.y) * n.yz;
  p.xy = rotate(pose.z) * p.xy;
  n.xy = rotate(pose.z) * n.xy;
  normal = n;
  point = p;
  gl_Position = vec4(p.xy, -p.z, 1. - .28 * p.z);
}`;

const fragment = `#version 300 es
precision highp float;
in vec3 point;
in vec3 normal;
in vec2 profile;
out vec4 color;
float strip(float x, float width) {
  return exp(-(x*x) / (width*width));
}
void main() {
  vec3 n = normalize(normal);
  vec3 v = normalize(vec3(0., 0., 3.57) - point);
  vec3 r = reflect(-v,n);
  float horizon = dot(r, normalize(vec3(-.26,.91,-.33)));
  float panel = dot(r, normalize(vec3(.84,.19,-.60)));
  float light = .30 + .35*horizon + .22*panel;
  light += .76*strip(horizon-.4,.29) + .42*strip(horizon+.55,.24);
  light += .69*strip(panel+.68,.18) + .45*strip(panel-.13,.12);
  light -= .30*strip(horizon+.13,.075) + .28*strip(panel+.30,.06);
  light += .4*pow(1.-abs(dot(n,v)),2.);
  light -= .17*max(0., -profile.x);
  // Two hairline grooves just inside the outer bevels.
  float edge = abs(profile.y);
  light += smoothstep(.75,.94,profile.x) * (.30*strip(edge-.74,.024)-.43*strip(edge-.69,.018));
  vec3 metal = mix(vec3(.20,.054,.030),vec3(.96,.56,.27),smoothstep(-.14,.79,light));
  metal = mix(metal,vec3(1.,.98,.84),smoothstep(.62,1.35,light));
  metal += vec3(.18,.14,.12)*strip(panel-.07,.024);
  color = vec4(metal,1.);
}`;

export function weddingBand(canvas: HTMLCanvasElement) {
  const mesh = surface(canvas, vertex, fragment, 192, 48);
  if (!mesh) return null;
  const { gl, program, render } = mesh;
  const pose = gl.getUniformLocation(program, 'pose');
  return (yaw: number, pitch: number, roll: number) => {
    gl.uniform3f(pose, yaw, pitch, roll);
    render();
  };
}
