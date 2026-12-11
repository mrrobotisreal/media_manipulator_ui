/**
 * MM221: composite one content (text) layer raster onto the image, the GLSL twin of
 * `compositeContentPixel` (lib/photo/text/raster.ts) and of `composite_content` in
 * scripts/server/photo_render.py. The layer texture (`uPrev`, premultiplied RGBA) covers only the
 * layer's pixel region `uP[0]` = (x0, y0, w, h) in output pixels at `uP[1].x` = S texels per
 * pixel; each output pixel is the mean of its S×S texels (the server's supersampled coverage,
 * `canvasRaster.ts` downsamplePremultiplied). `uSize` is the output size. W3C compositing: the blend applies where the backdrop is opaque, the source colour where it
 * is not, then source-over; opacity × mask scales the layer's alpha.
 */
export const CONTENT_FRAG = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 fragColor;

uniform sampler2D uSource;
uniform sampler2D uPrev;   // the layer raster (premultiplied)
uniform sampler2D uMask;
uniform int uHasMask;
uniform vec4 uP[40];
uniform vec2 uSize;
uniform float uOpacity;
uniform int uBlend; // 0 normal, 1 multiply, 2 screen, 3 overlay

float blendCh(float cb, float cs) {
  if (uBlend == 1) return cb * cs;
  if (uBlend == 2) return cb + cs - cb * cs;
  if (uBlend == 3) return cb <= 0.5 ? 2.0 * cb * cs : 1.0 - 2.0 * (1.0 - cb) * (1.0 - cs);
  return cs;
}

void main() {
  vec4 src = texture(uSource, vUV);
  vec2 px = vUV * uSize;
  vec2 luv = (px - uP[0].xy) / uP[0].zw;
  if (luv.x < 0.0 || luv.y < 0.0 || luv.x >= 1.0 || luv.y >= 1.0) { fragColor = src; return; }
  int S = int(uP[1].x + 0.5);
  ivec2 base = ivec2(floor(px - uP[0].xy)) * S;
  vec4 L = vec4(0.0);
  for (int j = 0; j < 4; j++) {
    if (j >= S) break;
    for (int i = 0; i < 4; i++) {
      if (i >= S) break;
      L += texelFetch(uPrev, base + ivec2(i, j), 0);
    }
  }
  L /= float(S * S);
  float mv = uHasMask == 1 ? texture(uMask, vUV).r : 1.0;
  float a = L.a * clamp(uOpacity * mv, 0.0, 1.0);
  if (a <= 0.0 || L.a <= 0.0) { fragColor = src; return; }
  vec3 s = L.rgb / L.a;
  float A = src.a;
  float outA = a + A * (1.0 - a);
  vec3 blended = (1.0 - A) * s + A * vec3(blendCh(src.r, s.r), blendCh(src.g, s.g), blendCh(src.b, s.b));
  vec3 res = outA > 0.0 ? (a * blended + A * (1.0 - a) * src.rgb) / outA : src.rgb;
  fragColor = vec4(res, outA);
}`;

/** `uBlend` index of a content blend mode. */
export const CONTENT_BLEND_INDEX = { normal: 0, multiply: 1, screen: 2, overlay: 3 } as const;
