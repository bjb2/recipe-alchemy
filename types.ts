
export interface Item {
  id: string;
  name: string;
  emoji: string;
  tier: number;
}

export interface PlacedItem extends Item {
  instanceId: string;
  x: number;
  y: number;
  isDragging?: boolean;
}

export type RecipeBook = Record<string, string>;
