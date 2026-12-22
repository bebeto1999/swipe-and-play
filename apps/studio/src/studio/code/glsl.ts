/**
 * GLSL for the shader editor: a small stream-language for highlighting, the default shader pair a
 * new shader asset starts from, and a WebGL2 compile check that mirrors the PlayCanvas preamble.
 */
import { t } from '@sap/shared/i18n';
import { StreamLanguage, type StreamParser } from '@codemirror/language';

const KEYWORDS = new Set(['attribute', 'varying', 'uniform', 'in', 'out', 'inout', 'const', 'void', 'if', 'else', 'for', 'while', 'do', 'return', 'break', 'continue', 'discard', 'precision', 'highp', 'mediump', 'lowp', 'struct', 'layout', 'flat', 'smooth', 'invariant', 'centroid']);
const TYPES = new Set(['float', 'int', 'uint', 'bool', 'vec2', 'vec3', 'vec4', 'ivec2', 'ivec3', 'ivec4', 'uvec2', 'uvec3', 'uvec4', 'bvec2', 'bvec3', 'bvec4', 'mat2', 'mat3', 'mat4', 'mat2x2', 'mat2x3', 'mat2x4', 'mat3x2', 'mat3x3', 'mat3x4', 'mat4x2', 'mat4x3', 'mat4x4', 'sampler2D', 'sampler3D', 'samplerCube', 'sampler2DShadow', 'sampler2DArray']);
const BUILTINS = new Set(['gl_Position', 'gl_FragColor', 'gl_FragCoord', 'gl_PointSize', 'gl_PointCoord', 'gl_VertexID', 'gl_InstanceID', 'gl_FrontFacing', 'gl_FragDepth', 'pcFragColor0']);
const FUNCTIONS = new Set(['radians', 'degrees', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'pow', 'exp', 'log', 'exp2', 'log2', 'sqrt', 'inversesqrt', 'abs', 'sign', 'floor', 'ceil', 'fract', 'mod', 'min', 'max', 'clamp', 'mix', 'step', 'smoothstep', 'length', 'distance', 'dot', 'cross', 'normalize', 'faceforward', 'reflect', 'refract', 'texture', 'texture2D', 'textureCube', 'dFdx', 'dFdy', 'fwidth', 'transpose', 'inverse', 'round', 'trunc', 'isnan', 'isinf', 'all', 'any', 'not', 'lessThan', 'greaterThan', 'equal']);

interface GlslState { inComment: boolean; }

const glslParser: StreamParser<GlslState> = {
  name: 'glsl',
  startState: () => ({ inComment: false }),
  token(stream, state) {
    if (state.inComment) {
      if (stream.skipTo('*/')) { stream.match('*/'); state.inComment = false; } else stream.skipToEnd();
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.sol() && stream.peek() === '#') { stream.skipToEnd(); return 'meta'; }
    if (stream.match('//')) { stream.skipToEnd(); return 'comment'; }
    if (stream.match('/*')) { state.inComment = true; return 'comment'; }
    if (stream.match(/^(0x[0-9a-fA-F]+|\d+\.?\d*([eE][-+]?\d+)?[fFuU]?|\.\d+([eE][-+]?\d+)?[fF]?)/)) return 'number';
    if (stream.match(/^[A-Za-z_][\w]*/)) {
      const word = stream.current();
      if (word === 'true' || word === 'false') return 'bool';
      if (KEYWORDS.has(word)) return 'keyword';
      if (TYPES.has(word)) return 'typeName';
      if (BUILTINS.has(word)) return 'builtin';
      if (FUNCTIONS.has(word)) return 'variableName.function';
      return 'variableName';
    }
    if (stream.match(/^[-+*/%=<>!&|^~?:]+/)) return 'operator';
    if (stream.match(/^[{}()[\];,.]/)) return 'punctuation';
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: '//', block: { open: '/*', close: '*/' } } },
};

export const glsl = StreamLanguage.define(glslParser);

/** The vertex shader a new shader asset starts from (PlayCanvas 2.x ShaderMaterial convention). */
export const DEFAULT_VERTEX = `// Vertex shader. mMiner binds these attributes; the engine fills the matrices.
attribute vec3 vertex_position;
attribute vec3 vertex_normal;
attribute vec2 vertex_texCoord0;

uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform mat3 matrix_normal;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;

void main(void) {
  vec4 worldPos = matrix_model * vec4(vertex_position, 1.0);
  vWorldPos = worldPos.xyz;
  vNormal = normalize(matrix_normal * vertex_normal);
  vUv = vertex_texCoord0;
  gl_Position = matrix_viewProjection * worldPos;
}
`;

/** The fragment shader a new shader asset starts from: moving stripes, lit a little. */
export const DEFAULT_FRAGMENT = `// Fragment shader. uTime is seconds since the scene started (mMiner sets it every frame).
uniform float uTime;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;

void main(void) {
  float stripe = step(0.5, fract(vUv.y * 8.0 + uTime * 0.5));
  vec3 amber = vec3(0.95, 0.70, 0.24);
  vec3 dark = vec3(0.08, 0.09, 0.11);
  float light = 0.55 + 0.45 * max(dot(normalize(vNormal), normalize(vec3(0.4, 1.0, 0.3))), 0.0);
  gl_FragColor = vec4(mix(dark, amber, stripe) * light, 1.0);
}
`;

/** What a shader may use; shown in the editor and in the report. */
export const SHADER_CONTRACT = {
  attributes: ['vertex_position (vec3)', 'vertex_normal (vec3)', 'vertex_texCoord0 (vec2)', 'vertex_texCoord1 (vec2)', 'vertex_color (vec4)', 'vertex_tangent (vec4)'],
  uniforms: ['matrix_model (mat4)', 'matrix_viewProjection (mat4)', 'matrix_normal (mat3)', 'matrix_view (mat4)', 'view_position (vec3)', 'uTime (float, seconds)'],
  output: 'gl_FragColor',
};

export interface GlslCheck { ok: boolean; errors: string[]; }

const VERTEX_PREAMBLE = '#version 300 es\nprecision highp float;\nprecision highp int;\n#define attribute in\n#define varying out\n#define texture2D texture\n#define textureCube texture\n';
const FRAGMENT_PREAMBLE = '#version 300 es\nprecision highp float;\nprecision highp int;\n#define varying in\nlayout(location = 0) out highp vec4 pcFragColor0;\n#define gl_FragColor pcFragColor0\n#define texture2D texture\n#define textureCube texture\n';

let gl: WebGL2RenderingContext | null | undefined;

function context(): WebGL2RenderingContext | null {
  if (gl !== undefined) return gl;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 4; canvas.height = 4;
    gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
  } catch { gl = null; }
  return gl ?? null;
}

function tidy(log: string, offset: number, stage: string): string[] {
  const out: string[] = [];
  for (const raw of log.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^ERROR:\s*\d+:(\d+):\s*(.*)$/);
    if (m) out.push(t`${stage} line ${Math.max(1, Number(m[1]) - offset)}: ${m[2]}`);
    else out.push(`${stage}: ${line}`);
  }
  return out.slice(0, 4);
}

/** Compiles both shaders in a throwaway WebGL2 context the way the engine will. Null when WebGL2 is missing. */
export function checkGlsl(vertex: string, fragment: string): GlslCheck | null {
  const g = context();
  if (!g) return null;
  const errors: string[] = [];
  const compile = (type: number, preamble: string, src: string, stage: string) => {
    const sh = g.createShader(type);
    if (!sh) return null;
    g.shaderSource(sh, preamble + src.replace(/^\s*#version[^\n]*\n/, ''));
    g.compileShader(sh);
    if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) {
      errors.push(...tidy(g.getShaderInfoLog(sh) ?? t('unknown error'), preamble.split('\n').length - 1, stage));
      g.deleteShader(sh);
      return null;
    }
    return sh;
  };
  const vs = compile(g.VERTEX_SHADER, VERTEX_PREAMBLE, vertex, t('Vertex'));
  const fs = compile(g.FRAGMENT_SHADER, FRAGMENT_PREAMBLE, fragment, t('Fragment'));
  if (vs && fs) {
    const prog = g.createProgram();
    if (prog) {
      g.attachShader(prog, vs); g.attachShader(prog, fs); g.linkProgram(prog);
      if (!g.getProgramParameter(prog, g.LINK_STATUS)) errors.push(t`Link: ${(g.getProgramInfoLog(prog) ?? t('unknown error')).trim()}`);
      g.deleteProgram(prog);
    }
  }
  if (vs) g.deleteShader(vs);
  if (fs) g.deleteShader(fs);
  return { ok: errors.length === 0, errors };
}
