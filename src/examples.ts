import { PredefinedExample } from './types';

export const PREDEFINED_EXAMPLES: PredefinedExample[] = [
  {
    id: 'ex-astronaut',
    name: 'Astronauta Lunar',
    prompt: 'A highly detailed 3D astronaut walking on the lunar surface, space suit, detailed helmet.',
    modelUrl: 'https://modelviewer.dev/shared-assets/models/Astronaut.glb',
    thumbnailUrl: 'https://images.unsplash.com/photo-1614728894747-a83421e2b9c9?w=400&auto=format&fit=crop&q=60',
    type: 'text_to_3d'
  },
  {
    id: 'ex-helmet',
    name: 'Capacete Cyberpunk',
    prompt: 'Futuristic sci-fi damaged cybernetic helmet, gold accents, battle-worn details, detailed visor, PBR.',
    modelUrl: 'https://modelviewer.dev/shared-assets/models/DamagedHelmet.glb',
    thumbnailUrl: 'https://images.unsplash.com/photo-1589254065878-42c9da997008?w=400&auto=format&fit=crop&q=60',
    type: 'image_to_3d',
    imageSrc: 'https://images.unsplash.com/photo-1589254065878-42c9da997008?w=400&auto=format&fit=crop&q=60'
  }
];

export const CREATIVE_PROMPT_SUGGESTIONS = [
  'A cute tiny red dragon sitting on an egg, cartoon style, highly detailed',
  'A futuristic hoverboard with neon blue glowing stripes, cyberpunk style',
  'A classic medieval treasure chest, dark wood, heavy iron locks, golden glow',
  'An antique typewriter made of brass and dark mahogany wood, detailed keys',
  'A cute golden retriever puppy wearing a tiny wizard hat, fantasy style',
  'A majestic ancient sword stuck inside a glowing crystal rock, legendary relic',
  'A sleek minimal sports car, matte black finish, red headlights, modern design'
];
