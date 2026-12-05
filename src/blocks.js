// Block ids and the block table. The tests import these by name.
export const AIR = 0, STONE = 1, DIRT = 2, GRASS = 3, SAND = 4,
  WOOD = 5, LEAF = 6, SHARD = 7, BEACON = 8, PLANK = 9;

// Array indexed by id: { id, name, color: 0xRRGGBB, solid, emissive }
export const BLOCKS = [
  { id: AIR,    name: 'air',    color: 0x000000, solid: false, emissive: false },
  { id: STONE,  name: 'stone',  color: 0x7d8590, solid: true,  emissive: false },
  { id: DIRT,   name: 'dirt',   color: 0x8a5a33, solid: true,  emissive: false },
  { id: GRASS,  name: 'grass',  color: 0x5cbf3c, solid: true,  emissive: false },
  { id: SAND,   name: 'sand',   color: 0xe8d9a0, solid: true,  emissive: false },
  { id: WOOD,   name: 'wood',   color: 0x4a3320, solid: true,  emissive: false },
  { id: LEAF,   name: 'leaves', color: 0x1e6b30, solid: true,  emissive: false },
  { id: SHARD,  name: 'shard',  color: 0x9b5cf6, solid: true,  emissive: true  },
  { id: BEACON, name: 'beacon', color: 0xf5b301, solid: true,  emissive: true  },
  { id: PLANK,  name: 'planks', color: 0xc9a06c, solid: true,  emissive: false },
];

export function isSolid(id) {
  return id !== AIR;
}