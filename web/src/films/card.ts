import { WebGLRenderer, type WebGLRendererParameters } from 'three';

/** A renderer that uses the graphics card. Throws where there is none. */
export function cardRenderer(canvas: HTMLCanvasElement, more: WebGLRendererParameters = {}) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true, ...more });
  // Chromium does not always admit that it draws on the processor, which would stutter and starve the video.
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const card = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|basic render|software/i.test(card)) { renderer.dispose(); renderer.forceContextLoss(); throw new Error(`no graphics card (${card})`); }
  return renderer;
}
