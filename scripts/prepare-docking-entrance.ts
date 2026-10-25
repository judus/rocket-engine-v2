import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Exact authored prototype -> explicit LDR asset variant, not a runtime fallback.
 * Preserve geometry; bake bounded emission and use an opaque RGB texture export. */
export function prepareDockingEntrance(
  source: Uint8Array,
  opaquePng: Uint8Array,
): Uint8Array {
  const sha = createHash('sha256').update(source).digest('hex');
  if (
    sha !== '93f0edbec26c82e2f022a381d43cc295668e841437365469355aaaa8c7a4e8f9'
  )
    throw new Error('Unexpected docking entrance source revision');
  if (
    createHash('sha256').update(opaquePng).digest('hex') !==
    '46b200e1a8c6600063d3c239307501c45d67a2a05bfc9e3ee5bfaf84950b72cf'
  )
    throw new Error('Unexpected opaque docking texture revision');
  const view = new DataView(
    source.buffer,
    source.byteOffset,
    source.byteLength,
  );
  const jsonLength = view.getUint32(12, true);
  const doc = JSON.parse(
    new TextDecoder().decode(source.subarray(20, 20 + jsonLength)),
  ) as {
    images: { bufferView: number; mimeType: string }[];
    bufferViews: { buffer: number; byteOffset?: number; byteLength: number }[];
    buffers: { byteLength: number }[];
    materials: {
      emissiveFactor?: number[];
      extensions?: Record<string, { emissiveStrength: number }>;
    }[];
    extensionsUsed?: string[];
    extensionsRequired?: string[];
  };
  const extension = 'KHR_materials_emissive_strength';
  for (const material of doc.materials) {
    const strength = material.extensions?.[extension]?.emissiveStrength;
    if (strength === undefined) continue;
    material.emissiveFactor = material.emissiveFactor!.map((v) =>
      Math.min(1, v * strength),
    );
    delete material.extensions![extension];
    if (Object.keys(material.extensions!).length === 0)
      delete material.extensions;
  }
  for (const field of ['extensionsUsed', 'extensionsRequired'] as const)
    if (doc[field]) {
      doc[field] = doc[field].filter((e) => e !== extension);
      if (doc[field].length === 0) delete doc[field];
    }
  // The source OPAQUE material ignores image alpha in glTF. Our current texture
  // contract is opaque pixels only; replace just that image with its RGB export.
  const oldBinary = source.subarray(28 + jsonLength);
  const imageOffset = Math.ceil(oldBinary.length / 4) * 4;
  const binary = new Uint8Array(
    Math.ceil((imageOffset + opaquePng.length) / 4) * 4,
  );
  binary.set(oldBinary);
  binary.set(opaquePng, imageOffset);
  const imageView = doc.bufferViews[doc.images[0]!.bufferView]!;
  imageView.byteOffset = imageOffset;
  imageView.byteLength = opaquePng.length;
  doc.buffers[0]!.byteLength = binary.length;
  const rest = new Uint8Array(8 + binary.length);
  new DataView(rest.buffer).setUint32(0, binary.length, true);
  new DataView(rest.buffer).setUint32(4, 0x004e4942, true);
  rest.set(binary, 8);
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const padded = Math.ceil(json.length / 4) * 4;
  const output = new Uint8Array(20 + padded + rest.length),
    header = new DataView(output.buffer);
  output.set(source.subarray(0, 12));
  header.setUint32(8, output.length, true);
  header.setUint32(12, padded, true);
  header.setUint32(16, 0x4e4f534a, true);
  output.fill(32, 20, 20 + padded);
  output.set(json, 20);
  output.set(rest, 20 + padded);
  return output;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [source, destination, opaqueImage] = process.argv.slice(2);
  if (!source || !destination || !opaqueImage)
    throw new Error(
      'Usage: prepare-docking-entrance <source.glb> <output.glb> <opaque.png>',
    );
  const bytes = prepareDockingEntrance(
    await readFile(source),
    await readFile(opaqueImage),
  );
  await mkdir(dirname(resolve(destination)), { recursive: true });
  await writeFile(destination, bytes);
  process.stdout.write(
    `Prepared LDR docking entrance: ${createHash('sha256').update(bytes).digest('hex')}\n`,
  );
}
