import {
  AgXToneMapping,
  FloatType,
  HalfFloatType,
  LinearFilter,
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
  private size = { width: 1, height: 1 };
  private scale = 1;
  private read: WebGLRenderTarget;
  private write: WebGLRenderTarget;
  private quad = new Mesh(new PlaneGeometry(2, 2));
  private quadScene = new Scene().add(this.quad);
  private quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private count = 0;

  private average = new ShaderMaterial({
    uniforms: { previous: { value: null }, current: { value: null }, weight: { value: 1 } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */ `
      uniform sampler2D previous, current;
      uniform float weight;
      varying vec2 vUv;
      void main() {
        // The limit keeps one very bright reflection from leaving a dot in the average.
        vec3 color = min(texture2D(current, vUv).rgb, vec3(12.0));
        gl_FragColor = vec4(mix(texture2D(previous, vUv).rgb, color, weight), 1.0);
      }
    `,
    blending: NoBlending,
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
    const precise = renderer.extensions.has("EXT_color_buffer_float");
    const options = {
      type: precise ? FloatType : HalfFloatType,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    } as const;
    this.read = new WebGLRenderTarget(1, 1, options);
    this.write = new WebGLRenderTarget(1, 1, options);
    renderer.toneMapping = AgXToneMapping;
  }

  setSize(width: number, height: number) {
    this.size = { width, height };
    for (const target of [this.sampleTarget, this.read, this.write]) target.setSize(width, height);
    this.previewScale = this.scale;
    this.reset();
  }

  /** Resolution while something moves, relative to the still image. */
  get previewScale() {
    return this.scale;
  }
  set previewScale(scale: number) {
    this.scale = scale;
    this.previewTarget.setSize(Math.ceil(this.size.width * scale), Math.ceil(this.size.height * scale));
  }

  /** Makes the scene draw where the previews go, to compile shaders for it. */
  bind() {
    this.renderer.setRenderTarget(this.previewTarget);
  }

  reset() {
    this.count = 0;
  }

  /** Draws one render straight to the screen. */
  draw(scene: Scene, camera: Camera) {
    this.render(scene, camera, this.previewTarget);
    this.present(this.previewTarget.texture);
  }

  accumulate(scene: Scene, camera: Camera) {
    this.render(scene, camera, this.sampleTarget);
    this.count += 1;
    this.average.uniforms.previous!.value = this.read.texture;
    this.average.uniforms.current!.value = this.sampleTarget.texture;
    this.average.uniforms.weight!.value = 1 / this.count;
    this.drawQuad(this.average, this.write);
    [this.read, this.write] = [this.write, this.read];
  }

  presentAverage() {
    this.present(this.read.texture);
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
    this.renderer.render(this.quadScene, this.quadCamera);
  }
}
