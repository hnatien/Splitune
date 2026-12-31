// The light on Home's close (26 §4.8, §10), for WebGL 1: one sheet of light, folded into a Z and
// squeezed in the middle. `s` runs across the sheet. Where the sheet is squeezed a pixel covers
// more of it, so it burns white and shows its threads; where it lies open it is soft and grey. Red
// covers a little less of the sheet than green and blue, which gives every edge its cool rim.

export const LIGHT_VERTEX = `
attribute vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }
`

export const LIGHT_FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time;

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float noise(float x) {
  float i = floor(x), f = fract(x);
  return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f));
}


// The sheet's own shape across its width: soft edges and one darker channel.
float body(float s) { return smoothstep(0.0, 0.2, s) * smoothstep(1.0, 0.79, s); }
float channel(float s, float at, float wide) { return 1.0 - smoothstep(wide * 0.2, wide, abs(s - at)); }

void main() {
  vec2 p = (2.0 * gl_FragCoord.xy - size) / size.y;
  p.x *= 4.18 / max(size.x / size.y, 1.7);
  const float reach = 6.4;
  // The line the sheet hangs on: it falls to the right, a little steeper as it goes.
  float y = p.y - 0.1 + 0.168 * p.x + 0.012 * p.x * p.x + 0.04 * sin(p.x * 0.6 + time * 0.2);
  // The sheet is squeezed near the middle of the picture and opens steadily towards both ends.
  float near = p.x + 0.35 - 0.45 * sin(time * 0.13);
  float turn = 0.95 + 3.3 / (1.0 + 0.36 * near * near);
  float a = 0.86 * p.x / reach + turn * y, over = max(abs(a) - 1.5708, 0.0);
  float bend = over > 0.0 ? sign(a) * (1.0 - 0.17 * over * over) : sin(a);
  float tight = over > 0.0 ? 0.0 : cos(a);
  float width = 5.6 + 0.4 * sin(time * 0.17 + 1.0);
  float centre = -0.1 - 1.45 * cos(time * 0.24);
  float s = (p.x - reach * bend - centre) / width + 0.5;
  // The width of one pixel in s: threads finer than that are averaged away, never shimmering.
  float px = (1.0 + reach * turn * tight) * 2.0 / size.y / width;

  // Red covers a little less of the sheet than green and blue, so its edges run cool; the slow
  // drift turns one of them warm for a while.
  float cool = 1.07 + 0.035 * sin(time * 0.31), drift = 0.014 * sin(time * 0.19 + 0.6);
  vec3 across = vec3((s - 0.5) * cool + 0.5 + drift, s, (s - 0.5) * (0.994 - 0.01 * sin(time * 0.27)) + 0.5 - drift * 0.4);
  vec3 light = vec3(body(across.r), body(across.g), body(across.b));

  float at = 0.47 + 0.04 * sin(time * 0.21), wide = 0.145 + 0.03 * sin(time * 0.29 + 2.0);
  vec3 dark = vec3(channel(across.r, at - 0.012, wide * 1.55), channel(across.g, at, wide), channel(across.b, at, wide * 0.97));
  dark.r = max(dark.g, 0.8 * dark.r);
  vec3 tint = mix(vec3(0.06, 0.18, 0.25), vec3(0.11, 0.21, 0.16), 0.5 + 0.5 * sin(time * 0.37));
  light *= mix(vec3(1.0), tint, dark);

  // Broad folds in the light, finer rings where the sheet lies open.
  float open = 1.0 - tight;
  float fold = 0.72 + 0.5 * (noise(s * 7.0 - time * 0.2) - 0.35);
  fold *= 1.0 + 0.3 * open * (noise(s * 26.0 + time * 0.16) - 0.5);
  float ring = fract(s * 13.0 - time * 0.09 + 0.8 * noise(s * 5.0));
  fold *= 1.0 - 0.24 * open * smoothstep(0.0, 0.7, ring) * smoothstep(1.0, 0.7, ring);
  light *= fold * (0.9 + 0.45 * sin(p.x * 0.5 + time * 0.24 + 2.8));
  light *= mix(1.5, 7.0, pow(tight, 6.0) * exp(-0.15 * near * near));
  light *= 1.0 - smoothstep(0.2, 1.5, over);
  light = 1.0 - exp(-1.5 * light * mix(vec3(1.0), vec3(1.0, 0.94, 0.91), open));

  // Threads show only where the sheet is squeezed.
  float thread = noise(s * 44.0 + time * 0.05) * (1.0 - smoothstep(0.012, 0.028, px));
  float line = pow(0.5 + 0.5 * sin(s * 84.0 + 12.0 * noise(s * 7.0)), 2.5) * (1.0 - smoothstep(0.016, 0.034, px));
  light *= 1.0 - tight * tight * exp(-0.12 * near * near) * (0.08 * thread + 0.24 * line * smoothstep(0.3, 0.8, noise(s * 13.0 + 4.0)));

  float v = gl_FragCoord.y / size.y;
  light *= smoothstep(0.0, 0.26, v) * smoothstep(1.0, 0.8, v);
  light += (hash(dot(gl_FragCoord.xy, vec2(0.0671, 0.5837))) - 0.5) / 255.0;
  gl_FragColor = vec4(light, 1.0);
}
`
