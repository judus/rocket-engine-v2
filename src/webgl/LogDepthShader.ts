/** Keep ordinary clip-space near/far clipping; remap only the stored fragment
 * depth. Every geometry draw in the target must use the same depth convention. */
export function logDepthShader(source: string, vertex: boolean): string {
  const renamed = source.replace('void main()', 'void logDepthMain()');
  return (
    renamed +
    (vertex
      ? '\nout highp float cameraDepth;\nvoid main(){logDepthMain();cameraDepth=gl_Position.w;}'
      : '\nin highp float cameraDepth;\nuniform float logDepthScale;\nvoid main(){logDepthMain();gl_FragDepth=log2(1.0+max(0.0,cameraDepth))*logDepthScale;}')
  );
}
