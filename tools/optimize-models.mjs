// Re-create public/models/gulf-character.glb from the untouched source (tools/models-src/gulf-character.src.glb).
// Usage: node tools/optimize-models.mjs
// Meshopt + WebP textures (<=1024px). Mesh/primitives/triangles are NOT joined, simplified or flattened,
// because src/app/shared/three/character.ts splits meshes by triangle position into body/arms/feet pivots.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'tools/models-src/gulf-character.src.glb');
const out = join(root, 'public/models/gulf-character.glb');
execFileSync('npx', ['-y', '@gltf-transform/cli@4', 'optimize', src, out,
  '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', '1024',
  '--join', 'false', '--simplify', 'false', '--instance', 'false', '--flatten', 'false', '--palette', 'false'],
  { stdio: 'inherit', shell: true });
