import type { Rating } from '@shared/rating';
import type { UpAxis } from '@/render/fit';

export interface DemoEntry {
  readonly slug: string;
  readonly splat: number;
  readonly thumb: number;
  readonly upAxis: UpAxis;
  readonly rating: Rating;
  readonly daysAgo: number;
}

export const DEMO_CATALOG: readonly DemoEntry[] = [
  {
    slug: 'vintage-cash-register',
    splat: require('../../assets/splats/vintage-cash-register.spz'),
    thumb: require('../../assets/thumbs/vintage-cash-register.png'),
    upAxis: '+Y',
    daysAgo: 1,
    rating: {
      name: 'Mid-Century Cash Register',
      category: 'Shop Machine',
      rarity: 'Legendary',
      rarityScore: 96,
      reasoning:
        'A complete mechanical register with its original drawer, branded keys and crank, in collector condition decades after shops moved to screens.',
      flavorText: 'Every key a heavy clunk, every sale a tiny ceremony. The drawer still opens like a drumroll.',
      stats: { age: 88, craft: 91, condition: 74, uniqueness: 90 },
    },
  },
  {
    slug: 'oak-armchair',
    splat: require('../../assets/splats/oak-armchair.spz'),
    thumb: require('../../assets/thumbs/oak-armchair.png'),
    upAxis: '+Y',
    daysAgo: 3,
    rating: {
      name: 'Oak and Leather Armchair',
      category: 'Furniture',
      rarity: 'Rare',
      rarityScore: 79,
      reasoning:
        'A solid oak frame with a stitched leather seat and back, a carefully made design piece that is uncommon outside design shops and collectors.',
      flavorText: 'Built for long afternoons and short naps. Squeaks only when you lie about how long you sat.',
      stats: { age: 42, craft: 86, condition: 88, uniqueness: 71 },
    },
  },
  {
    slug: 'fire-extinguisher',
    splat: require('../../assets/splats/fire-extinguisher.spz'),
    thumb: require('../../assets/thumbs/fire-extinguisher.png'),
    upAxis: '+Y',
    daysAgo: 6,
    rating: {
      name: 'Korean Fire Extinguisher',
      category: 'Safety Gear',
      rarity: 'Uncommon',
      rarityScore: 57,
      reasoning:
        'An everyday safety item, but the Korean labelling and older canister style make it an unusual find outside its home country.',
      flavorText: 'Calm in a crisis, loud about it. Keep within reach of anyone who has ever made toast.',
      stats: { age: 35, craft: 48, condition: 70, uniqueness: 58 },
    },
  },
  {
    slug: 'cordless-drill',
    splat: require('../../assets/splats/cordless-drill.spz'),
    thumb: require('../../assets/thumbs/cordless-drill.png'),
    upAxis: '+Y',
    daysAgo: 9,
    rating: {
      name: 'Cordless Power Drill',
      category: 'Tool',
      rarity: 'Common',
      rarityScore: 31,
      reasoning:
        'A mass-produced 18V drill found in most toolboxes, shown in used but working condition.',
      flavorText: 'Owned by many, lent to everyone, returned by nobody. The battery is always at one bar.',
      stats: { age: 18, craft: 52, condition: 61, uniqueness: 14 },
    },
  },
  {
    slug: 'potted-succulent',
    splat: require('../../assets/splats/potted-succulent.spz'),
    thumb: require('../../assets/thumbs/potted-succulent.png'),
    upAxis: '+Y',
    daysAgo: 12,
    rating: {
      name: 'Potted Succulent',
      category: 'Houseplant',
      rarity: 'Common',
      rarityScore: 16,
      reasoning:
        'A healthy succulent in a plain pot, the kind found on desks and windowsills everywhere.',
      flavorText: 'Thrives on neglect and sunlight. Has outlived three of your other plants and knows it.',
      stats: { age: 8, craft: 22, condition: 84, uniqueness: 12 },
    },
  },
];

export function demoEntry(slug: string | null | undefined): DemoEntry | undefined {
  return DEMO_CATALOG.find((entry) => entry.slug === slug);
}
