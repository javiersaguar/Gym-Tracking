import { NO_AXIS, STRIDE, type Figure, type Vec3 } from './body3d';

/* ────────────────────────────────────────────────────────────────────────────
 * Dibujo de la figura
 *
 * WebGL2 a pelo. Para una sola malla con una sola luz no hace falta un motor
 * de escenas entero: esto son dos sombreadores y dos pasadas, pesa cincuenta
 * veces menos y no deja nada corriendo cuando la figura está quieta.
 *
 * Aquí no se decide nada: recibe la cámara y el color de cada pieza, y pinta un
 * fotograma. Cuándo hace falta otro lo sabe el componente.
 * ──────────────────────────────────────────────────────────────────────── */

export type RGB = [number, number, number];

/** Cómo se pinta una pieza en este fotograma. */
export type Paint = {
  /** Color en sRGB, de 0 a 1. */
  color: RGB;
  /** 0 a 1: cuánto se separa del resto por estar elegida. */
  glow: number;
  /** 1 es opaca; 0, de cristal: solo se le ve el borde. */
  solid: number;
  /** Milímetros que se aparta hacia el fondo, para que lo de encima la tape del todo. */
  sink: number;
  /** 0 a 1: luz que le entra al quitarle lo de encima, que si no se vería negra. */
  bare: number;
};

export type Light = {
  tendon: RGB;
  /** Lo que se ve al fondo, entre músculo y músculo. */
  deep: RGB;
  /** Luz que llega de arriba y de abajo cuando nada la tapa. */
  sky: RGB;
  ground: RGB;
  key: number;
  rim: number;
  gloss: number;
  /** Cuánto se marcan las fibras. */
  fiber: number;
};

export type Camera = {
  yaw: number;
  /** Punto del cuerpo que queda en el centro del visor. */
  target: Vec3;
  distance: number;
  aspect: number;
};

/** Apertura vertical. Un teleobjetivo corto: deforma poco y aun así hay fondo. */
const FOV = (26 * Math.PI) / 180;
export const HALF = Math.tan(FOV / 2);
const DEPTH = 760;

const VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aId;
layout(location=2) in vec3 aNormal;
layout(location=3) in vec2 aSoft;
layout(location=4) in vec2 aUv;
layout(location=5) in vec2 aFiber;
uniform mat3 uTurn;
uniform vec4 uLens;
uniform vec3 uTarget;
uniform float uDistance;
uniform float uSide;
uniform vec3 uLow;
uniform float uStep;
uniform vec2 uFiber;
uniform vec4 uTint[MATS];
uniform vec3 uLayer[MATS];
out vec3 vNormal;
out vec3 vEye;
out vec2 vUv;
out vec2 vSoft;
out vec2 vFiber;
flat out vec4 vTint;
flat out float vSolid;
flat out float vBare;
flat out int vAxis;
void main() {
  vec3 p = uLow + aPos * uStep;
  p.x *= uSide;
  vec3 q = uTurn * (p - uTarget);
  q.z -= uDistance;
  int id = int(aId.x + .5);
  // Solo cambia quién tapa a quién: en pantalla la pieza sigue en su sitio.
  float back = q.z - uLayer[id].y;
  gl_Position = vec4(q.xy * uLens.xy, (back * uLens.z + uLens.w) * q.z / back, -q.z);
  vNormal = aNormal;
  vEye = -q;
  vUv = aUv;
  vSoft = aSoft;
  vFiber = aFiber * uFiber;
  vTint = uTint[id];
  vSolid = uLayer[id].x;
  vBare = uLayer[id].z;
  vAxis = int(aId.y + .5);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
in vec3 vNormal;
in vec3 vEye;
in vec2 vUv;
in vec2 vSoft;
in vec2 vFiber;
flat in vec4 vTint;
flat in float vSolid;
flat in float vBare;
flat in int vAxis;
uniform sampler2DArray uRelief;
uniform mat3 uTurn;
uniform float uSide;
uniform vec3 uTendon;
uniform vec3 uDeep;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec4 uPower; // luz principal, contraluz, brillo, fibra
out vec4 color;

float bump(float layer) {
  return (texture(uRelief, vec3(vUv, layer)).r * 255. - 128.) / 127. * .8;
}

float hash(ivec2 q) {
  uint h = uint(q.x) * 374761393u + uint(q.y) * 668265263u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float((h ^ (h >> 16u)) & 65535u) / 65535.;
}

/* Una hebra: ruido estirado a lo largo de la fibra. Devuelve la altura y su
   pendiente a lo ancho, que es la que inclina la luz. */
vec2 strand(vec2 x) {
  vec2 i = floor(x), f = x - i, w = f * f * (3. - 2. * f);
  ivec2 q = ivec2(i);
  float a = hash(q), b = hash(q + ivec2(1, 0)), c = hash(q + ivec2(0, 1)), d = hash(q + ivec2(1, 1));
  return vec2(mix(mix(a, b, w.x), mix(c, d, w.x), w.y), mix(b - a, d - c, w.y) * 6. * f.x * (1. - f.x));
}

void main() {
  // Donde dos caras se doblan una contra otra la normal se anula.
  vec3 n = dot(vNormal, vNormal) > 1e-4 ? normalize(vNormal) : vec3(0., -1., 0.);
  float open = vSoft.y, groove = 0.;
  vec3 base = vTint.rgb;
  if (vAxis < ${NO_AXIS}) {
    float a = bump(0.), b = bump(1.);
    vec3 smooth_ = n;
    n += vAxis == 0 ? vec3(0., a, b) : vAxis == 1 ? vec3(a, 0., b) : vec3(a, b, 0.);
    open = texture(uRelief, vec3(vUv, 2.)).r;
    n.x *= uSide;
    smooth_.x *= uSide;
    n = normalize(uTurn * n);
    smooth_ = uTurn * smooth_;

    // Hacia dónde crece la coordenada que cruza las fibras, sobre la superficie.
    vec3 dx = -dFdx(vEye), dy = -dFdy(vEye);
    vec3 r1 = cross(dy, smooth_), r2 = cross(smooth_, dx);
    float area = dot(dx, r1);
    vec3 across = abs(area) > 1e-7 ? (dFdx(vFiber.x) * r1 + dFdy(vFiber.x) * r2) / area : vec3(0.);
    float pixel = fwidth(vFiber.x);
    // Lo que no cabe en un píxel no se dibuja: si no, hierve al girar.
    float wide = smoothstep(4.2, 1.2, pixel), thin = smoothstep(1.3, .35, pixel);
    vec2 h1 = strand(vec2(vFiber.x / 3.9, vFiber.y / 64.));
    vec2 h2 = strand(vec2(vFiber.x / 1.35 + 40., vFiber.y / 38.));
    float slope = wide * .95 * h1.y / 3.9 + thin * .30 * h2.y / 1.35;
    float body = uPower.w * (1. - .6 * vSoft.x);
    n = normalize(n - across * slope * body);
    groove = (wide * (.5 - h1.x) + thin * .7 * (.5 - h2.x)) * body;
    base = mix(base, uTendon, vSoft.x * .82);
    base *= 1. - .30 * groove;
  } else {
    n.x *= uSide;
    n = normalize(uTurn * n);
    base = vSoft.x < .5 ? mix(base, uTendon, vSoft.x * 2.) : mix(uTendon, uDeep, vSoft.x * 2. - 1.);
  }
  open = max(open, vBare * .72);
  vec3 v = normalize(vEye);
  float facing = max(dot(n, v), 0.);

  /* En los surcos la luz rebota entre paredes del mismo color, así que se
     oscurecen tirando a su propio tono y no a gris. */
  vec3 shade = max(vec3(open), ((open * (2.0404 * base - .3324) - 4.7951 * base + .6417) * open + 2.7552 * base + .6903) * open);

  vec3 k = normalize(vec3(.46, .60, .66));
  float key = clamp((dot(n, k) + .18) / 1.18, 0., 1.);
  float fill = max(dot(n, normalize(vec3(-.78, .08, .62))), 0.);
  vec3 lit = base * (mix(uGround, uSky, .5 + .5 * n.y) * shade
    + uPower.x * key * mix(vec3(1.), shade, .75)
    + .20 * fill * shade);

  vec3 h = normalize(k + v);
  float nh = max(dot(n, h), 0.);
  float edge = pow(1. - facing, 4.);
  lit += uPower.z * open * (.55 * pow(nh, 22.) + .45 * pow(nh, 90.)) * (.7 + .5 * vSoft.x);
  lit += uPower.y * edge * open * (.35 + .65 * max(n.y + .3, 0.)) * mix(base, vec3(1.), .5);
  lit += vTint.a * (base * .22 + vec3(.05) + edge * .5);

  color = vec4(pow(clamp(lit, 0., 1.), vec3(1. / 2.2)), 1.);
  if (vSolid < .999) {
    float glass = .05 + .42 * pow(1. - facing, 2.2);
    color.a = mix(glass, 1., vSolid);
  }
  color.rgb *= color.a;
}`;

const linear = (c: number) => c ** 2.2;

export type Renderer = {
  draw: (camera: Camera, paint: Paint[], light: Light) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
};

export function createRenderer(gl: WebGL2RenderingContext, fig: Figure, planes: ImageBitmap[]): Renderer {
  const mats = fig.mats.length + 2;
  const compile = (type: number, source: string) => {
    const s = gl.createShader(type) as WebGLShader;
    gl.shaderSource(s, source.replaceAll('MATS', String(mats)));
    gl.compileShader(s);
    return s;
  };
  const program = gl.createProgram() as WebGLProgram;
  const shaders = [compile(gl.VERTEX_SHADER, VERTEX), compile(gl.FRAGMENT_SHADER, FRAGMENT)];
  for (const s of shaders) gl.attachShader(program, s);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(shaders.map((s) => gl.getShaderInfoLog(s)).join('\n') || 'El sombreador no enlaza');
  }
  for (const s of shaders) gl.deleteShader(s);
  gl.useProgram(program);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const u = {
    turn: at('uTurn'),
    lens: at('uLens'),
    target: at('uTarget'),
    distance: at('uDistance'),
    side: at('uSide'),
    tint: at('uTint'),
    layer: at('uLayer'),
    tendon: at('uTendon'),
    deep: at('uDeep'),
    sky: at('uSky'),
    ground: at('uGround'),
    power: at('uPower'),
  };
  gl.uniform3fv(at('uLow'), fig.lo);
  gl.uniform1f(at('uStep'), fig.step);
  gl.uniform2fv(at('uFiber'), fig.fiber);
  gl.uniform1i(at('uRelief'), 0);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = [gl.createBuffer(), gl.createBuffer()];
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0] as WebGLBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, fig.vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1] as WebGLBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, fig.indices, gl.STATIC_DRAW);
  const attribute = (i: number, n: number, type: number, normalized: boolean, offset: number) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, type, normalized, STRIDE, offset);
  };
  attribute(0, 3, gl.UNSIGNED_SHORT, false, 0);
  attribute(1, 2, gl.UNSIGNED_BYTE, false, 6);
  attribute(2, 3, gl.SHORT, true, 8);
  attribute(3, 2, gl.UNSIGNED_BYTE, true, 14);
  attribute(4, 2, gl.UNSIGNED_SHORT, true, 16);
  attribute(5, 2, gl.SHORT, false, 20);

  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 4, gl.R8, fig.width, fig.height, 3);
  planes.forEach((plane, k) => {
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, fig.width, fig.height, 1, gl.RED, gl.UNSIGNED_BYTE, plane);
    plane.close();
  });
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  const tint = new Float32Array(mats * 4);
  const layer = new Float32Array(mats * 3);

  /** Las dos mitades de unas piezas: la malla y su reflejo. */
  const halves = (wanted: (p: Paint) => boolean, paint: Paint[]) => {
    for (const side of [1, -1]) {
      gl.uniform1f(u.side, side);
      gl.frontFace(side > 0 ? gl.CCW : gl.CW);
      let from = 0;
      let count = 0;
      const flush = () => {
        if (count) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, from * 4);
        count = 0;
      };
      for (const run of fig.runs) {
        if (!wanted(paint[run.mat] as Paint)) {
          flush();
          continue;
        }
        if (!count) from = run.from;
        count += run.count;
      }
      flush();
    }
  };

  return {
    resize(width, height) {
      gl.canvas.width = width;
      gl.canvas.height = height;
      gl.viewport(0, 0, width, height);
    },

    draw(camera, paint, light) {
      const c = Math.cos(camera.yaw);
      const s = Math.sin(camera.yaw);
      // Por columnas: x del cuerpo, y (hacia la espalda) y z (hacia arriba).
      gl.uniformMatrix3fv(u.turn, false, [c, 0, -s, -s, 0, -c, 0, 1, 0]);
      const near = Math.max(20, camera.distance - DEPTH);
      const far = camera.distance + DEPTH;
      gl.uniform4f(u.lens, 1 / (HALF * camera.aspect), 1 / HALF, (far + near) / (near - far), (2 * far * near) / (near - far));
      gl.uniform3fv(u.target, camera.target);
      gl.uniform1f(u.distance, camera.distance);

      paint.forEach((p, i) => {
        p.color.forEach((x, k) => (tint[i * 4 + k] = linear(x)));
        tint[i * 4 + 3] = p.glow;
        layer.set([p.solid, p.sink, p.bare], i * 3);
      });
      gl.uniform4fv(u.tint, tint);
      gl.uniform3fv(u.layer, layer);
      gl.uniform3fv(u.tendon, light.tendon.map(linear));
      gl.uniform3fv(u.deep, light.deep.map(linear));
      gl.uniform3fv(u.sky, light.sky);
      gl.uniform3fv(u.ground, light.ground);
      gl.uniform4f(u.power, light.key, light.rim, light.gloss, light.fiber);

      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      halves((p) => p.solid >= 0.999, paint);
      if (paint.some((p) => p.solid < 0.999)) {
        /* Primero solo la profundidad: así, de una pieza de cristal se ve la
           cara de delante y no se le transparentan sus propias capas. */
        gl.colorMask(false, false, false, false);
        halves((p) => p.solid < 0.999, paint);
        gl.colorMask(true, true, true, true);
        gl.enable(gl.BLEND);
        gl.depthFunc(gl.LEQUAL);
        halves((p) => p.solid < 0.999, paint);
        gl.depthFunc(gl.LESS);
        gl.disable(gl.BLEND);
      }
    },

    dispose() {
      gl.deleteTexture(texture);
      gl.deleteVertexArray(vao);
      for (const b of buffers) gl.deleteBuffer(b);
      gl.deleteProgram(program);
    },
  };
}
