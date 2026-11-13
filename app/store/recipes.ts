import { accountId, listRecords, saveRecords, deleteRecord } from '../../services/accountData';

export interface SavedRecipe {
  id: string;
  name: string;
  proteinId: string;
  proteinName: string;
  proteinEmoji: string;
  ingredients: { name: string; quantity: string }[];
  steps: { title: string; description: string }[];
  chefTip: string;
  createdAt: number;
}

export async function getRecipes(): Promise<SavedRecipe[]> {
  return (await listRecords<SavedRecipe>(await accountId(), 'recipe')).map(row => row.value);
}

export async function saveRecipe(recipe: SavedRecipe): Promise<void> {
  await saveRecords(await accountId(), [{ kind: 'recipe', id: recipe.id, value: recipe }]);
}

export async function deleteRecipe(id: string): Promise<void> {
  await deleteRecord(await accountId(), 'recipe', id);
}
