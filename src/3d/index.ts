export { PerspectiveCamera } from './PerspectiveCamera.js';
export type { Vec3, ScreenPoint, ProjectedPoint } from './PerspectiveCamera.js';
export { transformPoint } from './Transform3D.js';
export type { Transform3D } from './Transform3D.js';
export {
  identityMatrix,
  multiplyMatrices,
  transformMatrix,
  matrixPoint,
} from './Matrix4.js';
export type { Matrix4 } from './Matrix4.js';
export { pickMesh3D } from './MeshPicking.js';
export type { MeshHit3D } from './MeshPicking.js';
export { MeshGeometry, Mesh3D } from './Mesh3D.js';
export type { GeometryFace, Material3D, ScreenDoor3D } from './Mesh3D.js';
export { Node3D } from './Node3D.js';
export { CanvasRenderer3D } from './CanvasRenderer3D.js';
export { collectFaces } from './collectFaces.js';
export { SoftwareDepthRenderer3D } from './SoftwareDepthRenderer3D.js';
export type { DepthRenderStats } from './SoftwareDepthRenderer3D.js';
export { projectFaces } from './SolidFaces.js';
export type { Face, ProjectedFace } from './SolidFaces.js';
export { parseGlb, loadGlb } from './GlbModel.js';
export type { GlbModel, GlbInstance, GlbCamera } from './GlbModel.js';

export { shadeFaces } from './Lighting3D.js';
export type {
  LinearColor,
  Light3D,
  AmbientLight3D,
  DirectionalLight3D,
  PointLight3D,
  SpotLight3D,
} from './Lighting3D.js';

export { normalMatrix } from './NormalMatrix.js';

export { TextureImage, DynamicTextureImage } from './TextureImage.js';
export type { TextureSource3D } from './TextureImage.js';
export type {
  TextureBinding3D,
  TextureWrap,
  TextureFilter,
} from './TextureImage.js';

export { embeddedGlbImages } from './GlbModel.js';
export type { EmbeddedGlbImage } from './GlbModel.js';

export {
  EnvironmentMap,
  bakeEnvironment,
  cubeDirection,
} from './EnvironmentMap.js';
export type { CubeFaces, EnvironmentLight3D } from './EnvironmentMap.js';

export { directionalShadowMatrix } from './DirectionalShadow.js';
export type {
  DirectionalShadow3D,
  DirectionalShadowRegion3D,
} from './DirectionalShadow.js';

export { skyBackgroundView } from './SkyBackground.js';
export type { SkyBackground3D, SkyBackgroundView } from './SkyBackground.js';

export { VideoTextureImage } from './VideoTextureImage.js';

export type { DetailSurface3D } from './DetailSurface.js';

export { glbWorldLights } from './GlbLights.js';
export type { GlbLight } from './GlbLights.js';

export { staticMeshBatches } from './StaticMeshBatch.js';
export type { StaticMeshPart } from './StaticMeshBatch.js';

export type { PointShadows3D } from './PointShadow.js';

export { staticSceneBatches } from './StaticSceneBatch.js';

export { PortalVisibility3D } from './PortalVisibility.js';
export type {
  PortalVisibilityResult3D,
  VisibilityCell3D,
  VisibilityPortal3D,
} from './PortalVisibility.js';

export type { StaticMeshBounds3D } from './StaticSceneBatch.js';

export { LocalLightSelection3D } from './LocalLightSelection3D.js';
