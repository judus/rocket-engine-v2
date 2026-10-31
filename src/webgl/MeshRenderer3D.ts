import { LocalLightSelection3D } from '../3d/LocalLightSelection3D.js';
import { PointShadowTracker3D } from '../3d/PointShadowTracker3D.js';
import { maxGpuLights } from './LightUniforms.js';
import type { TextureBinding3D } from '../3d/TextureImage.js';
import type { PointShadows3D } from '../3d/PointShadow.js';
import type { ToneMapping3D } from './LightingDisplay.js';
import { meshIntersectsClip } from '../3d/MeshClipBounds.js';
import { skyBackgroundView } from '../3d/SkyBackground.js';
import type { SkyBackground3D } from '../3d/SkyBackground.js';
import type { WebGLRenderTarget } from './RenderTarget.js';
import type { DirectionalShadow3D } from '../3d/DirectionalShadow.js';
import type { EnvironmentLight3D } from '../3d/EnvironmentMap.js';
import type {
  Mesh3D,
  Node3D,
  PerspectiveCamera,
  Light3D,
  LinearColor,
  Vec3,
} from '../3d/index.js';
import { matrixPoint, multiplyMatrices } from '../3d/Matrix4.js';
import { WebGLColorRenderer } from './ColorRenderer.js';
import type { ColorMesh, ColorDraw, ColorVertex } from './ColorRenderer.js';

/** Expand immutable convex faces once; placement and perspective stay on the GPU.
 * Opaque #rrggbb colors match the CPU depth renderer; the lit variant also retains linear factors and normals.
 */
export function meshColorVertices(
  mesh: Mesh3D,
  lighting = false,
  materialResponse = false,
  normalMapping = false,
): readonly ColorVertex[] {
  const vertices: ColorVertex[] = [];
  for (const face of mesh.geometry.faces) {
    const material = mesh.materials[face.material]!;
    const hex = material.color;
    if (!/^#[0-9a-f]{6}$/i.test(hex))
      throw new Error('WebGL mesh colors require opaque #rrggbb');
    const rgb = Number.parseInt(hex.slice(1), 16);
    const decode = (n: number) => {
      n /= 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    };
    let color: LinearColor = [
      decode(rgb >> 16),
      decode((rgb >> 8) & 255),
      decode(rgb & 255),
    ];
    const factors = [
      material.metallicFactor ?? 1,
      material.roughnessFactor ?? 1,
    ] as const;
    if (
      materialResponse &&
      !factors.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
    )
      throw new Error('Invalid metallic/roughness factors');
    const emission = material.emissiveFactor ?? [0, 0, 0];
    let flat = { x: 0, y: 0, z: 0 };
    if (lighting) {
      const base = material.baseColorFactor;
      if (base) {
        if (
          base.length !== 4 ||
          !Array.from(base).every(
            (v) => Number.isFinite(v) && v >= 0 && v <= 1,
          ) ||
          base[3] !== 1
        )
          throw new Error(
            'GPU lighting requires opaque linear baseColorFactor',
          );
        color = [base[0]!, base[1]!, base[2]!];
      }
      if (
        emission.length !== 3 ||
        !Array.from(emission).every(
          (v) => Number.isFinite(v) && v >= 0 && v <= 1e6,
        )
      )
        throw new Error('Invalid emissiveFactor');
      // Newell normal, matching the existing CPU flat-lighting convention.
      for (let i = 0; i < face.indices.length; i++) {
        const p = mesh.geometry.vertices[face.indices[i]!]!,
          q =
            mesh.geometry.vertices[
              face.indices[(i + 1) % face.indices.length]!
            ]!;
        flat.x += (p.y - q.y) * (p.z + q.z);
        flat.y += (p.z - q.z) * (p.x + q.x);
        flat.z += (p.x - q.x) * (p.y + q.y);
      }
    }
    for (let i = 1; i < face.indices.length - 1; i++) {
      for (const index of [
        face.indices[0]!,
        face.indices[i]!,
        face.indices[i + 1]!,
      ]) {
        if (!lighting)
          vertices.push({ position: mesh.geometry.vertices[index]!, color });
        else {
          const n = mesh.geometry.normals[index] ?? flat,
            length = Math.hypot(n.x, n.y, n.z);
          if (!Number.isFinite(length))
            throw new Error('Invalid geometry normal');
          vertices.push({
            position: mesh.geometry.vertices[index]!,
            color,
            normal: length
              ? { x: n.x / length, y: n.y / length, z: n.z / length }
              : { x: 0, y: 0, z: 0 },
            emission: emission as LinearColor,
            ...(normalMapping && mesh.geometry.tangents[index]
              ? { tangent: mesh.geometry.tangents[index] }
              : {}),
            ...(materialResponse ? { materialFactors: factors } : {}),
            ...(mesh.geometry.texCoords[index]
              ? { texCoord: mesh.geometry.texCoords[index] }
              : {}),
          });
        }
      }
    }
  }
  return vertices;
}

export interface MeshRenderStats {
  readonly drawCalls: number;
  readonly triangles: number;
  readonly cachedMeshes: number;
  readonly uploadedBytes: number;
}
export interface MeshRenderOptions {
  /** Optional CPU stage timings; never waits for GPU completion. */
  readonly profileCpu?: (stage: string, milliseconds: number) => void;
  readonly target?: WebGLRenderTarget;
  readonly clearColor?: readonly [number, number, number];
  readonly background?: SkyBackground3D;
  readonly depthTest?: boolean;
  readonly reverseOrder?: boolean;
  /** Conservative mesh AABB culling, independent for camera and shadow view. */
  readonly frustumCulling?: boolean;
  readonly lights?: readonly Light3D[];
  /** Color visibility only. Shadow capture and GPU resource retention remain independent. */
  readonly colorVisible?: (node: Node3D) => boolean;
  /** Select a bounded light set from lights; exclusive with lightsForNode. */
  readonly automaticLightSelection?: boolean;
  /** Detect positional-light and opaque-caster changes before shadow capture. */
  readonly automaticPointShadows?: boolean;
  readonly lightsForNode?: (node: Node3D) => readonly Light3D[] | undefined;
  readonly lightingEnabled?: boolean;
  readonly materialResponseEnabled?: boolean;
  readonly materialDebug?: 'none' | 'occlusion' | 'roughness' | 'metallic';
  readonly normalMappingEnabled?: boolean;
  readonly normalDebug?: boolean;
  readonly environment?: EnvironmentLight3D;
  readonly shadow?: DirectionalShadow3D;
  readonly pointShadows?: PointShadows3D;
  readonly pointShadowsEnabled?: boolean;
  readonly exposure?: number;
  readonly toneMapping?: ToneMapping3D;
  readonly shadowDebug?: boolean;
}

/** Pass overrides cannot change the prepared camera, visibility or shadow set. */
export type MeshRenderPassOptions = Omit<
  MeshRenderOptions,
  | 'background'
  | 'reverseOrder'
  | 'frustumCulling'
  | 'colorVisible'
  | 'lightsForNode'
  | 'automaticLightSelection'
  | 'automaticPointShadows'
  | 'shadow'
  | 'pointShadows'
> & {
  /** Ignore prepared per-node lights and use this pass's global lights instead. */
  readonly useNodeLights?: boolean;
};

/** Valid until the renderer prepares another frame or is disposed.
 * Render all passes synchronously before mutating scene, lights or texture data. */
export interface PreparedMeshFrame {
  render(options?: MeshRenderPassOptions): MeshRenderStats;
}

/** Optional unlit Node3D adapter, using existing mesh/material bindings and camera.
 * Context-local cache by immutable Mesh3D identity. Unused entries retire after each render.
 * No scene, camera, canvas, event or clock ownership. Recreate after context restoration.
 * Faces are two-sided; optional per-fragment Lambert lighting, no CPU projection. Optional opaque base-color textures; one binding per mesh primitive.
 */
export class WebGLMeshRenderer3D {
  readonly #renderer: WebGLColorRenderer;
  #cache = new Map<Mesh3D, ColorMesh>();
  #centers = new WeakMap<Mesh3D, Vec3>();
  #opacities = new WeakMap<Mesh3D, number>();
  #disposed = false;
  #generation = 0;
  #lightSelection: LocalLightSelection3D | undefined;
  #lightSources: readonly Light3D[] = [];
  #lightSignature = '';
  #shadowTracker: PointShadowTracker3D | undefined;
  #residentMeshes = new Set<Mesh3D>();
  #textureBindings = new WeakMap<Mesh3D, readonly TextureBinding3D[]>();
  readonly #lighting: boolean;
  readonly #textures: boolean;
  readonly #materialResponse: boolean;
  readonly #materialMaps: boolean;
  readonly #detailMapping: boolean;
  readonly #normalMapping: boolean;
  readonly #logDepth: boolean;
  constructor(
    gl: WebGL2RenderingContext,
    options: {
      readonly lighting?: boolean;
      readonly textures?: boolean;
      readonly materialResponse?: boolean;
      readonly materialMaps?: boolean;
      readonly detailMapping?: boolean;
      readonly normalMapping?: boolean;
      readonly environment?: boolean;
      readonly shadows?: boolean;
      readonly pointShadows?: boolean;
      readonly logarithmicDepth?: boolean;
    } = {},
  ) {
    this.#logDepth = options.logarithmicDepth ?? false;
    this.#lighting = options.lighting ?? false;
    this.#textures = options.textures ?? false;
    this.#materialResponse = options.materialResponse ?? false;
    this.#materialMaps = options.materialMaps ?? false;
    this.#detailMapping = options.detailMapping ?? false;
    this.#normalMapping = options.normalMapping ?? false;
    if (!gl.getContextAttributes()?.depth)
      throw new Error('WebGL mesh renderer requires a depth buffer');
    this.#renderer = new WebGLColorRenderer(gl, {
      lighting: this.#lighting,
      textures: this.#textures,
      materialResponse: this.#materialResponse,
      materialMaps: this.#materialMaps,
      detailMapping: this.#detailMapping,
      normalMapping: this.#normalMapping,
      environment: options.environment ?? false,
      shadows: options.shadows ?? false,
      pointShadows: options.pointShadows ?? false,
      logarithmicDepth: this.#logDepth,
    });
  }

  render(
    root: Node3D,
    camera: PerspectiveCamera,
    width: number,
    height: number,
    options: MeshRenderOptions = {},
  ): MeshRenderStats {
    return this.prepareFrame(root, camera, width, height, options).render();
  }

  /** Traverse, cull, resolve bindings and sort once for multiple render passes.
   * Shadow sources must include every shadow needed by any pass. Preparing again
   * invalidates older frames, including when preparation fails. */
  prepareFrame(
    root: Node3D,
    camera: PerspectiveCamera,
    width: number,
    height: number,
    options: MeshRenderOptions = {},
  ): PreparedMeshFrame {
    const generation = ++this.#generation;
    const started = options.profileCpu ? performance.now() : 0;
    if (this.#disposed) throw new Error('WebGL mesh renderer is disposed');
    this.#validateTarget(width, height, options);
    const clip = camera.clipMatrix(width, height);
    const background = options.background
      ? skyBackgroundView(options.background, camera, width, height)
      : undefined;
    if (options.automaticLightSelection && options.lightsForNode)
      throw new Error(
        'Automatic light selection and lightsForNode are mutually exclusive',
      );
    let lightSelectionMs = 0;
    const lightSelectionStarted =
      options.automaticLightSelection && options.profileCpu
        ? performance.now()
        : 0;
    if (options.automaticLightSelection) {
      const lights = options.lights ?? [];
      const signature = JSON.stringify(lights);
      if (!this.#lightSelection)
        this.#lightSelection = new LocalLightSelection3D(maxGpuLights, lights);
      else if (
        signature !== this.#lightSignature ||
        lights.length !== this.#lightSources.length ||
        lights.some((light, index) => light !== this.#lightSources[index])
      )
        this.#lightSelection.setLights(lights);
      this.#lightSignature = signature;
      this.#lightSources = Array.from(lights);
      options = {
        ...options,
        lights: lights.filter(
          (light) => light.kind === 'ambient' || light.kind === 'directional',
        ),
        lightsForNode: this.#lightSelection.lightsForNode,
      };
    }
    if (options.automaticLightSelection && options.profileCpu)
      lightSelectionMs += performance.now() - lightSelectionStarted;
    if (options.automaticPointShadows) {
      if (!options.pointShadows)
        throw new Error('Automatic shadow tracking requires pointShadows');
      this.#shadowTracker ??= new PointShadowTracker3D();
      options = {
        ...options,
        pointShadows: this.#shadowTracker.update(root, options.pointShadows),
      };
    }
    const capturePointShadows =
      options.pointShadows &&
      this.#renderer.pointShadowNeedsUpdate(options.pointShadows);
    const depths = new Map<ColorDraw, number>();
    const used = new Set<Mesh3D>(),
      draws: ColorDraw[] = [];
    const orders = new Map<ColorDraw, number>();
    root.traverse((node, world) => {
      if (!node.mesh || !node.mesh.geometry.faces.length) return;
      const material =
        node.mesh.materials[node.mesh.geometry.faces[0]!.material]!;
      if (material.detailSurface && !this.#detailMapping)
        throw new Error('Detail mapping pipeline is not enabled');
      let opacity = this.#opacities.get(node.mesh);
      if (opacity === undefined) {
        opacity = material.opacity ?? 1;
        if (
          node.mesh.geometry.faces.some(
            (f) => (node.mesh!.materials[f.material]!.opacity ?? 1) !== opacity,
          )
        )
          throw new Error(
            'Split different material opacities into separate primitives',
          );
        this.#opacities.set(node.mesh, opacity);
      }
      opacity *= node.worldOpacity();
      if (opacity === 0) return;
      used.add(node.mesh);
      const transform = multiplyMatrices(clip, world);
      const colorVisible =
        (options.colorVisible?.(node) ?? true) &&
        (!options.frustumCulling ||
          meshIntersectsClip(node.mesh.geometry, transform));
      const shadow = options.shadow;
      const shadowVisible =
        !!shadow &&
        meshIntersectsClip(
          node.mesh.geometry,
          multiplyMatrices(shadow.matrix, world),
        );
      const detailShadowVisible =
        !!shadow?.detail &&
        meshIntersectsClip(
          node.mesh.geometry,
          multiplyMatrices(shadow.detail.matrix, world),
        );
      if (
        !colorVisible &&
        !(
          capturePointShadows &&
          node.castsShadow &&
          opacity === 1 &&
          !material.screenDoor &&
          !material.textureAlpha
        ) &&
        !(
          shadow &&
          (shadow.enabled ?? true) &&
          node.castsShadow &&
          opacity === 1 &&
          !material.screenDoor &&
          !material.textureAlpha &&
          (shadowVisible || detailShadowVisible)
        )
      )
        return;
      const texture = material.baseColorTexture,
        metallicRoughnessTexture = material.metallicRoughnessTexture,
        occlusionTexture = material.occlusionTexture,
        emissiveTexture = material.emissiveTexture,
        normalTexture = material.normalTexture;
      used.add(node.mesh);
      let mesh = this.#cache.get(node.mesh);
      if (!mesh) {
        if (
          node.mesh.geometry.faces.some(
            (f) =>
              (node.mesh!.materials[f.material]!.unlit ?? false) !==
              (material.unlit ?? false),
          )
        )
          throw new Error(
            'Split lit and unlit materials into separate primitives',
          );
        if (
          node.mesh.geometry.faces.some(
            (face) =>
              !Object.is(
                node.mesh!.materials[face.material]!
                  .environmentIntensityScale ?? 1,
                material.environmentIntensityScale ?? 1,
              ),
          )
        )
          throw new Error(
            'Split different environment response scales into separate primitives',
          );
        if (
          node.mesh.geometry.faces.some((face) => {
            const pattern = node.mesh!.materials[face.material]!.screenDoor;
            return (
              (node.mesh!.materials[face.material]!.saturation ?? 1) !==
                (material.saturation ?? 1) ||
              pattern?.offset?.[0] !== material.screenDoor?.offset?.[0] ||
              pattern?.offset?.[1] !== material.screenDoor?.offset?.[1] ||
              pattern?.fill !== material.screenDoor?.fill ||
              pattern?.repeat[0] !== material.screenDoor?.repeat[0] ||
              pattern?.repeat[1] !== material.screenDoor?.repeat[1]
            );
          })
        )
          throw new Error(
            'Split different coverage patterns into separate primitives',
          );
        for (const key of [
          'baseColorTexture',
          'metallicRoughnessTexture',
          'occlusionTexture',
          'emissiveTexture',
          'normalTexture',
        ] as const) {
          const first = material[key];
          for (const face of node.mesh.geometry.faces) {
            const binding = node.mesh.materials[face.material]![key];
            if (
              binding?.image !== first?.image ||
              binding?.filter !== first?.filter ||
              binding?.wrapS !== first?.wrapS ||
              binding?.wrapT !== first?.wrapT
            )
              throw new Error(
                'Split meshes with different texture bindings into separate primitives',
              );
          }
        }
        if (
          normalTexture &&
          (!this.#normalMapping ||
            node.mesh.geometry.normals.length !==
              node.mesh.geometry.vertices.length ||
            node.mesh.geometry.tangents.length !==
              node.mesh.geometry.vertices.length)
        )
          throw new Error(
            'Normal maps require enabled pipeline, vertex normals and tangents',
          );
        if (
          this.#normalMapping &&
          node.mesh.geometry.faces.some(
            (f) =>
              (node.mesh!.materials[f.material]!.normalScale ?? 1) !==
              (material.normalScale ?? 1),
          )
        )
          throw new Error(
            'Split different normal scales into separate primitives',
          );
        if (
          this.#materialMaps &&
          node.mesh.geometry.faces.some(
            (f) =>
              (node.mesh!.materials[f.material]!.occlusionStrength ?? 1) !==
              (material.occlusionStrength ?? 1),
          )
        )
          throw new Error(
            'Split different occlusion strengths into separate primitives',
          );
        if (
          (metallicRoughnessTexture || occlusionTexture || emissiveTexture) &&
          !this.#materialMaps
        )
          throw new Error('Material-map pipeline is not enabled');
        if (
          (material.screenDoor ||
            material.detailSurface ||
            texture ||
            metallicRoughnessTexture ||
            occlusionTexture ||
            emissiveTexture ||
            normalTexture) &&
          (!this.#textures ||
            node.mesh.geometry.texCoords.length !==
              node.mesh.geometry.vertices.length)
        )
          throw new Error(
            'Textured meshes require texture pipeline and UV coordinates',
          );
        mesh = this.#renderer.upload(
          meshColorVertices(
            node.mesh,
            this.#lighting,
            this.#materialResponse,
            this.#normalMapping,
          ),
        );
        this.#cache.set(node.mesh, mesh);
      }
      if (
        node.mesh.materials.some(
          (m) => m.detailSurface !== material.detailSurface,
        )
      )
        throw new Error(
          'Split different detail surfaces into separate primitives',
        );
      const selectionStarted =
        options.automaticLightSelection && options.profileCpu
          ? performance.now()
          : 0;
      const localLights = options.lightsForNode?.(node);
      if (options.automaticLightSelection && options.profileCpu)
        lightSelectionMs += performance.now() - selectionStarted;
      const draw: ColorDraw = {
        ...(localLights ? { lights: localLights } : {}),
        mesh,
        opacity,
        unlit: material.unlit ?? false,
        textureAlpha: material.textureAlpha ?? false,
        ...(material.detailSurface
          ? { detailSurface: material.detailSurface }
          : {}),
        saturation: material.saturation ?? 1,
        ...(material.screenDoor ? { screenDoor: material.screenDoor } : {}),
        castsShadow: node.castsShadow,
        receivesShadow: node.receivesShadow,
        transform,
        colorVisible,
        shadowVisible,
        detailShadowVisible,
        world,
        ...(texture ? { texture } : {}),
        ...(normalTexture ? { normalTexture } : {}),
        ...(material.normalScale !== undefined
          ? { normalScale: material.normalScale }
          : {}),
        ...(metallicRoughnessTexture ? { metallicRoughnessTexture } : {}),
        ...(emissiveTexture ? { emissiveTexture } : {}),
        ...(occlusionTexture ? { occlusionTexture } : {}),
        ...(material.environmentIntensityScale !== undefined
          ? { environmentIntensityScale: material.environmentIntensityScale }
          : {}),
        ...(material.occlusionStrength !== undefined
          ? { occlusionStrength: material.occlusionStrength }
          : {}),
      };
      draws.push(draw);
      orders.set(draw, node.renderOrder);
      if (opacity < 1 || material.screenDoor || material.textureAlpha) {
        let center = this.#centers.get(node.mesh);
        if (!center) {
          const min = { x: Infinity, y: Infinity, z: Infinity },
            max = { x: -Infinity, y: -Infinity, z: -Infinity };
          for (const v of node.mesh.geometry.vertices)
            for (const axis of ['x', 'y', 'z'] as const) {
              min[axis] = Math.min(min[axis], v[axis]);
              max[axis] = Math.max(max[axis], v[axis]);
            }
          center = {
            x: (min.x + max.x) / 2,
            y: (min.y + max.y) / 2,
            z: (min.z + max.z) / 2,
          };
          this.#centers.set(node.mesh, center);
        }
        const p = matrixPoint(world, center);
        depths.set(
          draw,
          (p.x - camera.x) * Math.sin(camera.yaw) * Math.cos(camera.pitch) +
            (p.y - camera.y) * Math.sin(camera.pitch) +
            (p.z - camera.z) * Math.cos(camera.yaw) * Math.cos(camera.pitch),
        );
      }
    });
    if (this.#textures) {
      const owners = new Set<Mesh3D>();
      root.traverseNodes((node) => {
        if (node.mesh) owners.add(node.mesh);
      });
      if (
        owners.size !== this.#residentMeshes.size ||
        [...owners].some((mesh) => !this.#residentMeshes.has(mesh))
      ) {
        const resident = new Set<TextureBinding3D>();
        for (const mesh of owners) {
          let bindings = this.#textureBindings.get(mesh);
          if (!bindings) {
            bindings = mesh.materials.flatMap((material) =>
              [
                material.baseColorTexture,
                material.metallicRoughnessTexture,
                material.occlusionTexture,
                material.emissiveTexture,
                material.normalTexture,
                material.detailSurface?.colorTexture,
                material.detailSurface?.normalTexture,
              ].filter(
                (binding): binding is TextureBinding3D => binding !== undefined,
              ),
            );
            this.#textureBindings.set(mesh, bindings);
          }
          for (const binding of bindings) resident.add(binding);
        }
        this.#renderer.setTextureResidency(resident);
        this.#residentMeshes = owners;
      }
    }
    for (const [source, mesh] of this.#cache) {
      if (used.has(source)) continue;
      mesh.dispose();
      this.#cache.delete(source);
    }
    if (options.reverseOrder) draws.reverse();
    const opaque = draws.filter(
      (d) => d.opacity === 1 && !d.screenDoor && !d.textureAlpha,
    );
    const translucent = draws.filter(
      (d) => d.opacity! < 1 || d.screenDoor || d.textureAlpha,
    );
    // Primitive bounds-centre sorting; intersecting surfaces need content splitting.
    translucent.sort(
      (a, b) =>
        orders.get(a)! - orders.get(b)! || depths.get(b)! - depths.get(a)!,
    );
    draws.splice(0, draws.length, ...opaque, ...translucent);
    if (options.automaticLightSelection)
      options.profileCpu?.('light-selection', lightSelectionMs);
    options.profileCpu?.('prepare', performance.now() - started);
    const defaults = { ...options };
    const cameraPosition = { x: camera.x, y: camera.y, z: camera.z };
    const far = camera.far;
    let globalLightDraws: ColorDraw[] | undefined;
    return {
      render: (pass: MeshRenderPassOptions = {}): MeshRenderStats => {
        if (this.#disposed) throw new Error('WebGL mesh renderer is disposed');
        if (generation !== this.#generation)
          throw new Error('Prepared mesh frame is no longer valid');
        const options = { ...defaults, ...pass };
        this.#validateTarget(width, height, options);
        const passDraws =
          pass.useNodeLights === false
            ? (globalLightDraws ??= draws.map(
                ({ lights: _lights, ...draw }) => draw,
              ))
            : draws;
        const triangles = this.#renderer.drawFrame(
          passDraws,
          options.depthTest ?? true,
          {
            ...(options.profileCpu ? { profileCpu: options.profileCpu } : {}),
            ...(options.target ? { target: options.target } : {}),
            ...(options.clearColor ? { clearColor: options.clearColor } : {}),
            ...(background ? { background } : {}),
            ...(this.#logDepth ? { logarithmicDepthFar: far } : {}),
            lights: options.lights ?? [],
            enabled: options.lightingEnabled ?? true,
            cameraPosition,
            materialResponseEnabled: options.materialResponseEnabled ?? true,
            materialDebug: options.materialDebug ?? 'none',
            normalMappingEnabled: options.normalMappingEnabled ?? true,
            normalDebug: options.normalDebug ?? false,
            ...(options.environment
              ? { environment: options.environment }
              : {}),
            ...(options.shadow ? { shadow: options.shadow } : {}),
            shadowDebug: options.shadowDebug ?? false,
            ...(options.pointShadows
              ? { pointShadows: options.pointShadows }
              : {}),
            ...(options.pointShadowsEnabled !== undefined
              ? { pointShadowsEnabled: options.pointShadowsEnabled }
              : {}),
            ...(options.exposure !== undefined
              ? { exposure: options.exposure }
              : {}),
            ...(options.toneMapping !== undefined
              ? { toneMapping: options.toneMapping }
              : {}),
          },
        );
        return {
          drawCalls:
            draws.filter((d) => d.colorVisible !== false).length +
            Number(!!background),
          triangles,
          cachedMeshes: this.#cache.size,
          uploadedBytes: [...this.#cache.values()].reduce(
            (sum, m) =>
              sum +
              m.vertexCount *
                ((this.#textures ? 56 : this.#lighting ? 48 : 24) +
                  (this.#materialResponse ? 8 : 0) +
                  (this.#normalMapping ? 16 : 0)),
            0,
          ),
        };
      },
    };
  }

  #validateTarget(
    width: number,
    height: number,
    options: MeshRenderOptions,
  ): void {
    options.target?.assertContext(this.#renderer.gl);
    if (
      options.target &&
      (width !== options.target.width || height !== options.target.height)
    )
      throw new Error('Camera viewport must match render target dimensions');
    if (
      options.target &&
      (options.depthTest ?? true) &&
      !options.target.hasDepth
    )
      throw new Error('Depth testing requires a depth render target');
  }

  get lightSelectionStats() {
    return this.#lightSelection?.stats;
  }

  get backgroundStats() {
    return this.#renderer.backgroundStats;
  }
  get pointShadowStats() {
    return this.#renderer.pointShadowStats;
  }
  get shadowStats() {
    return this.#renderer.shadowStats;
  }
  get environmentStats() {
    return this.#renderer.environmentStats;
  }
  get textureUploadStats() {
    return this.#renderer.textureUploadStats;
  }
  get textureStats() {
    return this.#renderer.textureStats;
  }

  /** Diagnostic synchronous readback; exclude from performance comparisons. */
  readPixel(x: number, y: number): readonly number[] {
    return this.#renderer.readPixel(x, y);
  }
  dispose(): undefined {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#cache.clear();
    this.#residentMeshes.clear();
    this.#lightSelection = undefined;
    this.#lightSources = [];
    this.#shadowTracker = undefined;
    this.#renderer.dispose();
  }
}
