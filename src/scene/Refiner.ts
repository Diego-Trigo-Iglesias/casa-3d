import {
  AgXToneMapping,
  HalfFloatType,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
} from "three";
import type { Camera, Texture, WebGLRenderer } from "three";

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/**
 * Averages many renders of a still scene in linear space and shows the result
 * with tone mapping. The scene can change lights and camera between samples.
 */
export class Refiner {
  private previewTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  /** Without multisampling: moving the camera inside the pixel already smooths the edges. */
  private sampleTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  /** Half precision is enough for an average, and moves half the memory of full precision. */
  private averageTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private size = { width: 1, height: 1 };
  private scale = { preview: 1, still: 1 };
  private quad = new Mesh(new PlaneGeometry(2, 2));
  private quadScene = new Scene().add(this.quad);
  private quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private count = 0;
  /** One per frame sent to the graphics card that it may not have finished yet. */
  private fences: WebGLSync[] = [];

  private average = new ShaderMaterial({
    uniforms: { current: { value: null }, weight: { value: 1 } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D current;
      uniform float weight;
      varying vec2 vUv;
      void main() {
        // The limit keeps one very bright reflection from leaving a dot in the average.
        gl_FragColor = vec4(min(texture2D(current, vUv).rgb, vec3(12.0)), weight);
      }
    `,
    // Blended over the average so far, which saves reading it here and keeping a second copy.
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  private output = new ShaderMaterial({
    uniforms: { image: { value: null } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D image;
      varying vec2 vUv;
      void main() {
        vec2 fromCentre = vUv - 0.5;
        float vignette = 1.0 - dot(fromCentre, fromCentre) * 0.35;
        gl_FragColor = vec4(texture2D(image, vUv).rgb * vignette, 1.0);
        #include <tonemapping_fragment>
        // AgX is flat on purpose: bring back some contrast and colour.
        vec3 graded = pow(gl_FragColor.rgb, vec3(1.18)) * 1.06;
        float luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
        gl_FragColor.rgb = clamp(mix(vec3(luma), graded, 1.12), 0.0, 1.0);
        #include <colorspace_fragment>
      }
    `,
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
  });

  constructor(private renderer: WebGLRenderer) {
    renderer.toneMapping = AgXToneMapping;
    // They compile while the furniture loads, instead of stopping the first image.
    for (const [material, target] of [
      [this.average, this.averageTarget],
      [this.output, null],
    ] as const) {
      this.quad.material = material;
      renderer.setRenderTarget(target);
      renderer.compile(this.quadScene, this.quadCamera);
    }
  }

  setSize(width: number, height: number) {
    this.size = { width, height };
    this.previewScale = this.scale.preview;
    this.stillScale = this.scale.still;
  }

  /** Resolution while something moves, relative to the still image. */
  get previewScale() {
    return this.scale.preview;
  }
  set previewScale(scale: number) {
    this.scale.preview = scale;
    this.previewTarget.setSize(Math.ceil(this.size.width * scale), Math.ceil(this.size.height * scale));
  }

  /** Resolution of the still image, relative to the canvas. */
  get stillScale() {
    return this.scale.still;
  }
  set stillScale(scale: number) {
    this.scale.still = scale;
    for (const target of [this.sampleTarget, this.averageTarget])
      target.setSize(Math.ceil(this.size.width * scale), Math.ceil(this.size.height * scale));
    this.reset();
  }

  /** Makes the scene draw where the previews go, to compile shaders for it. */
  bind() {
    this.renderer.setRenderTarget(this.previewTarget);
  }

  reset() {
    this.count = 0;
  }

  /** To be called after everything that a frame draws. */
  endFrame() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (fence) this.fences.push(fence);
    gl.flush();
  }

  /** Frames that the graphics card still has to finish. The browser does not wait for it on its own. */
  get backlog() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    this.fences = this.fences.filter((fence) => {
      if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return true;
      gl.deleteSync(fence);
      return false;
    });
    return this.fences.length;
  }

  /** Draws one render straight to the screen. */
  draw(scene: Scene, camera: Camera) {
    this.render(scene, camera, this.previewTarget);
    this.present(this.previewTarget.texture);
  }

  accumulate(scene: Scene, camera: Camera) {
    this.render(scene, camera, this.sampleTarget);
    this.count += 1;
    this.average.uniforms.current!.value = this.sampleTarget.texture;
    this.average.uniforms.weight!.value = 1 / this.count;
    this.drawQuad(this.average, this.averageTarget);
  }

  presentAverage() {
    this.present(this.averageTarget.texture);
  }

  private render(scene: Scene, camera: Camera, target: WebGLRenderTarget) {
    this.renderer.setRenderTarget(target);
    this.renderer.render(scene, camera);
  }

  private present(image: Texture) {
    this.output.uniforms.image!.value = image;
    this.drawQuad(this.output, null);
  }

  private drawQuad(material: ShaderMaterial, target: WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    // It covers every pixel, and the average must be kept.
    this.renderer.autoClear = false;
    this.renderer.render(this.quadScene, this.quadCamera);
    this.renderer.autoClear = true;
  }
}
