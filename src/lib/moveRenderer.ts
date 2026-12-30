import type { Vec3 } from './body3d';
import type { Light, RGB } from './bodyRenderer';
import { meshOf, type Finish, type Gear } from './gear';
import { LOOK_STRIDE, type MoveFigure } from './moveFigure';
import { BONES } from './rig';

/* ────────────────────────────────────────────────────────────────────────────
 * Dibujo de una postura
 *
 * La figura articulada, el material y su sombra en el suelo. Los huesos viajan
 * como cuaterniones duales: al mezclar dos, el brazo se dobla y se retuerce sin
 * estrecharse, que es lo que pasa si se promedian matrices.
 * ──────────────────────────────────────────────────────────────────────── */

export type View = {
  /** Vuelta alrededor del cuerpo y altura desde la que se mira, en radianes. */
  yaw: number;
  pitch: number;
  target: Vec3;
  distance: number;
  aspect: number;
};

export type MoveLook = {
  /** Un color por pieza, más el del músculo que no se mide y el de la base. */
  figure: RGB[];
  /** Lo mismo para el lado que descansa, si es que descansa alguno. */
  idle: RGB[] | null;
  gear: Record<Finish, RGB>;
  light: Light;
  /** Opacidad de la sombra. */
  shadow: number;
};

const FOV = (22 * Math.PI) / 180;
export const LENS = Math.tan(FOV / 2);
const DEPTH = 2200;

const PLACE = `
uniform mat3 uTurn;
uniform vec4 uLens;
uniform vec3 uTarget;
uniform float uDistance;
uniform float uFlat;
out vec3 vNormal;
out vec3 vEye;
void place(vec3 w, vec3 n) {
  // Para la sombra todo se aplasta contra el suelo, un poco hacia atrás.
  if (uFlat > 0.) w = vec3(w.x - w.z * .16, w.y + w.z * .22, 0.);
  vec3 q = uTurn * (w - uTarget);
  q.z -= uDistance;
  gl_Position = vec4(q.xy * uLens.xy, q.z * uLens.z + uLens.w, -q.z);
  vNormal = uTurn * n;
  vEye = -q;
}`;

const SHADE = `
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec4 uPower;
uniform float uFlat;
uniform float uShadow;
in vec3 vNormal;
in vec3 vEye;
out vec4 color;
void shade(vec3 base, float open, float shine, vec3 normal) {
  if (uFlat > 0.) { color = vec4(0., 0., 0., uShadow); return; }
  vec3 n = dot(normal, normal) > 1e-6 ? normalize(normal) : vec3(0., 0., 1.);
  vec3 v = normalize(vEye);
  float facing = max(dot(n, v), 0.);
  vec3 dark = max(vec3(open), ((open * (2.0404 * base - .3324) - 4.7951 * base + .6417) * open + 2.7552 * base + .6903) * open);
  vec3 k = normalize(vec3(-.42, .66, .62));
  float key = clamp((dot(n, k) + .18) / 1.18, 0., 1.);
  float fill = max(dot(n, normalize(vec3(.8, .1, .6))), 0.);
  vec3 lit = base * (mix(uGround, uSky, .5 + .5 * n.y) * dark + uPower.x * key * mix(vec3(1.), dark, .75) + .20 * fill * dark);
  vec3 h = normalize(k + v);
  float nh = max(dot(n, h), 0.), edge = pow(1. - facing, 4.);
  lit += uPower.z * shine * open * (.55 * pow(nh, 22.) + .45 * pow(nh, 90.));
  lit += uPower.y * edge * open * (.35 + .65 * max(n.y + .3, 0.)) * mix(base, vec3(1.), .5);
  color = vec4(pow(clamp(lit, 0., 1.), vec3(1. / 2.2)), 1.);
}`;

const FIGURE = [
  `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aBone;
layout(location=3) in vec4 aWeight;
layout(location=4) in vec3 aLook;
uniform vec4 uBones[${BONES.length * 2}];
uniform float uSide;
uniform vec3 uTint[MATS];
${PLACE}
flat out vec3 vTint;
out vec2 vSoft;
void main() {
  ivec4 b = ivec4(aBone + .5) * 2;
  vec4 w = aWeight / (aWeight.x + aWeight.y + aWeight.z + aWeight.w), q = uBones[b.x], d = uBones[b.x + 1] * w.x, first = q;
  q *= w.x;
  for (int i = 1; i < 4; i++) {
    vec4 a = uBones[b[i]];
    float s = dot(a, first) < 0. ? -w[i] : w[i];
    q += a * s;
    d += uBones[b[i] + 1] * s;
  }
  float l = length(q);
  q /= l;
  d /= l;
  vec3 p = aPos + 2. * cross(q.xyz, cross(q.xyz, aPos) + q.w * aPos) + 2. * (q.w * d.xyz - d.w * q.xyz + cross(q.xyz, d.xyz));
  vec3 n = aNormal + 2. * cross(q.xyz, cross(q.xyz, aNormal) + q.w * aNormal);
  p.x *= uSide;
  n.x *= uSide;
  vTint = uTint[int(aLook.x * 255. + .5)];
  vSoft = aLook.yz * (255. / 252.);
  place(p, n);
}`,
  `#version 300 es
precision highp float;
${SHADE}
flat in vec3 vTint;
in vec2 vSoft;
uniform vec3 uTendon;
void main() {
  float side = gl_FrontFacing ? 1. : -1.;
  shade(mix(vTint, uTendon, vSoft.x * .8), (.3 + .7 * vSoft.y) * (side > 0. ? 1. : .5), side > 0. ? 1. : 0., vNormal * side);
}`,
];

const GEAR = [
  `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform vec4 uPose;
uniform vec3 uAt;
uniform vec3 uStretch;
${PLACE}
void main() {
  vec3 p = aPos * uStretch;
  p += 2. * cross(uPose.xyz, cross(uPose.xyz, p) + uPose.w * p);
  vec3 n = aNormal / uStretch;
  n += 2. * cross(uPose.xyz, cross(uPose.xyz, n) + uPose.w * n);
  place(p + uAt, n);
}`,
  `#version 300 es
precision highp float;
${SHADE}
uniform vec3 uColor;
uniform float uShine;
void main() { shade(uColor, 1., uShine, vNormal); }`,
];

/** Cuánto brilla cada acabado. */
const SHINE: Record<Finish, number> = { acero: 2.6, cojin: 0.7, disco: 1.1, cable: 0 };

const linear = (c: RGB): RGB => c.map((x) => x ** 2.2) as RGB;

export type MoveRenderer = {
  draw: (bones: Float32Array, gear: Gear[], view: View, look: MoveLook) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
};

/**
 * Compilar los sombreadores es lo que más tarda, y lo hace la tarjeta por su
 * cuenta: solo hay que esperar a que acabe en vez de quedarse mirando.
 */
export async function createMoveRenderer(gl: WebGL2RenderingContext, fig: MoveFigure): Promise<MoveRenderer> {
  const mats = fig.mats.length + 2;
  const build = (sources: string[]) => {
    const program = gl.createProgram() as WebGLProgram;
    const shaders = sources.map((source, i) => {
      const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER) as WebGLShader;
      gl.shaderSource(s, source.replaceAll('MATS', String(mats)));
      gl.compileShader(s);
      gl.attachShader(program, s);
      return s;
    });
    gl.linkProgram(program);
    const check = () => {
      if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
        throw new Error(shaders.map((s) => gl.getShaderInfoLog(s)).join('\n') || 'El sombreador no enlaza');
      }
      for (const s of shaders) gl.deleteShader(s);
    };
    const known = new Map<string, WebGLUniformLocation | null>();
    const at = (name: string) => {
      if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name));
      return known.get(name) as WebGLUniformLocation | null;
    };
    return { program, at, check };
  };
  const figure = build(FIGURE);
  const gearing = build(GEAR);
  const apart = gl.getExtension('KHR_parallel_shader_compile');
  if (apart) {
    const done = () => [figure, gearing].every((p) => gl.getProgramParameter(p.program, apart.COMPLETION_STATUS_KHR));
    while (!gl.isContextLost() && !done()) await new Promise((ok) => setTimeout(ok, 12));
  }
  figure.check();
  gearing.check();

  const body = gl.createVertexArray();
  gl.bindVertexArray(body);
  const buffer = (target: number, data: ArrayBufferView) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  };
  const buffers = [buffer(gl.ARRAY_BUFFER, fig.shape)];
  const attribute = (i: number, n: number, type: number, normalized: boolean, stride: number, offset: number) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, type, normalized, stride, offset);
  };
  attribute(0, 3, gl.FLOAT, false, 24, 0);
  attribute(1, 3, gl.FLOAT, false, 24, 12);
  buffers.push(buffer(gl.ARRAY_BUFFER, fig.look));
  attribute(2, 4, gl.UNSIGNED_BYTE, false, LOOK_STRIDE, 0);
  attribute(3, 4, gl.UNSIGNED_BYTE, true, LOOK_STRIDE, 4);
  attribute(4, 3, gl.UNSIGNED_BYTE, true, LOOK_STRIDE, 8);
  buffers.push(buffer(gl.ELEMENT_ARRAY_BUFFER, fig.indices));

  /* Cada forma se construye la primera vez que sale y se queda. */
  const meshes = new Map<string, { vao: WebGLVertexArrayObject; count: number }>();
  const mesh = (shape: Gear['shape']) => {
    const key = JSON.stringify(shape);
    const known = meshes.get(key);
    if (known) return known;
    const { vertices, indices } = meshOf(shape);
    const vao = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(vao);
    buffers.push(buffer(gl.ARRAY_BUFFER, new Float32Array(vertices)));
    attribute(0, 3, gl.FLOAT, false, 24, 0);
    attribute(1, 3, gl.FLOAT, false, 24, 12);
    buffers.push(buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices)));
    const made = { vao, count: indices.length };
    meshes.set(key, made);
    return made;
  };

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  const tint = new Float32Array(mats * 3);
  /* Al levantar un brazo, el hombro, el pecho y el dorsal se ven por dentro. En
     ellos se dibuja también esa cara, en sombra; en los demás no hace falta. */
  const hollow = fig.runs.filter((r) => /^(hombro|pecho|espalda\.(dorsal|redondo))/.test(fig.mats[r.mat] ?? ''));

  return {
    resize(width, height) {
      gl.canvas.width = width;
      gl.canvas.height = height;
      gl.viewport(0, 0, width, height);
    },

    draw(bones, gear, view, look) {
      const [c, s] = [Math.cos(view.yaw), Math.sin(view.yaw)];
      const [cp, sp] = [Math.cos(view.pitch), Math.sin(view.pitch)];
      // Por columnas: primero la vuelta y luego la inclinación hacia abajo.
      const turn = [c, s * sp, -s * cp, -s, c * sp, -c * cp, 0, cp, sp];
      const near = Math.max(60, view.distance - DEPTH);
      const far = view.distance + DEPTH;
      const lens: [number, number, number, number] = [
        1 / (LENS * view.aspect),
        1 / LENS,
        (far + near) / (near - far),
        (2 * far * near) / (near - far),
      ];
      const common = (p: typeof figure, flat: boolean) => {
        gl.useProgram(p.program);
        gl.uniformMatrix3fv(p.at('uTurn'), false, turn);
        gl.uniform4fv(p.at('uLens'), lens);
        gl.uniform3fv(p.at('uTarget'), view.target);
        gl.uniform1f(p.at('uDistance'), view.distance);
        gl.uniform1f(p.at('uFlat'), flat ? 1 : 0);
        gl.uniform1f(p.at('uShadow'), look.shadow);
        gl.uniform3fv(p.at('uSky'), look.light.sky);
        gl.uniform3fv(p.at('uGround'), look.light.ground);
        gl.uniform4f(p.at('uPower'), look.light.key, look.light.rim, look.light.gloss, 0);
      };
      const drawGear = (flat: boolean) => {
        common(gearing, flat);
        for (const g of gear) {
          if (flat && g.finish === 'cable') continue;
          const m = mesh(g.shape);
          gl.bindVertexArray(m.vao);
          gl.uniform4fv(gearing.at('uPose'), g.turn);
          gl.uniform3fv(gearing.at('uAt'), g.at);
          gl.uniform3fv(gearing.at('uStretch'), g.stretch);
          gl.uniform3fv(gearing.at('uColor'), linear(look.gear[g.finish]));
          gl.uniform1f(gearing.at('uShine'), SHINE[g.finish]);
          gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
        }
      };
      const drawFigure = (flat: boolean) => {
        common(figure, flat);
        gl.uniform3fv(figure.at('uTendon'), linear(look.light.tendon));
        gl.bindVertexArray(body);
        for (const half of [0, 1]) {
          ((half && look.idle) || look.figure).forEach((x, i) => tint.set(linear(x), i * 3));
          gl.uniform3fv(figure.at('uTint'), tint);
          gl.uniform1f(figure.at('uSide'), half ? -1 : 1);
          gl.uniform4fv(figure.at('uBones'), bones, half * BONES.length * 8, BONES.length * 8);
          gl.frontFace(half ? gl.CW : gl.CCW);
          gl.drawElements(gl.TRIANGLES, fig.indices.length, gl.UNSIGNED_INT, 0);
          if (flat) continue;
          gl.cullFace(gl.FRONT);
          for (const run of hollow) gl.drawElements(gl.TRIANGLES, run.count, gl.UNSIGNED_INT, run.from * 4);
          gl.cullFace(gl.BACK);
        }
        gl.frontFace(gl.CCW);
      };

      gl.clearStencil(0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      if (look.shadow > 0) {
        // Cada punto del suelo se oscurece una vez, por muchas piezas que le den sombra.
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(gl.EQUAL, 0, 255);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        drawGear(true);
        drawFigure(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.STENCIL_TEST);
      }
      drawGear(false);
      drawFigure(false);
    },

    dispose() {
      for (const b of buffers) gl.deleteBuffer(b);
      for (const m of meshes.values()) gl.deleteVertexArray(m.vao);
      gl.deleteVertexArray(body);
      gl.deleteProgram(figure.program);
      gl.deleteProgram(gearing.program);
    },
  };
}
