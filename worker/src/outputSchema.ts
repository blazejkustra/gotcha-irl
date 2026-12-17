import { RARITIES } from '../../shared/rating';

const integerScore = { type: 'integer', description: 'Integer from 0 to 100.' } as const;

const ratingSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'At most 48 characters.' },
    category: { type: 'string', description: 'At most 32 characters.' },
    rarity: { type: 'string', enum: [...RARITIES] },
    rarityScore: integerScore,
    reasoning: { type: 'string', description: 'One sentence, at most 240 characters.' },
    flavorText: { type: 'string', description: 'At most 140 characters, no em dashes.' },
    stats: {
      type: 'object',
      properties: { age: integerScore, craft: integerScore, condition: integerScore, uniqueness: integerScore },
      required: ['age', 'craft', 'condition', 'uniqueness'],
      additionalProperties: false,
    },
  },
  required: ['name', 'category', 'rarity', 'rarityScore', 'reasoning', 'flavorText', 'stats'],
  additionalProperties: false,
} as const;

function subjectOnly(subject: 'person' | 'unclear') {
  return {
    type: 'object',
    properties: { subject: { type: 'string', const: subject } },
    required: ['subject'],
    additionalProperties: false,
  } as const;
}

export const MODEL_OUTPUT_JSON_SCHEMA = {
  anyOf: [
    {
      type: 'object',
      properties: { subject: { type: 'string', const: 'object' }, rating: ratingSchema },
      required: ['subject', 'rating'],
      additionalProperties: false,
    },
    subjectOnly('person'),
    subjectOnly('unclear'),
  ],
} as const;
