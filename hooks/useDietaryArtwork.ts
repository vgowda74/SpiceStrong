import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { assertAccount } from '@/services/accountData';
import { getDietaryRestrictions } from '@/services/dietaryService';
import { useAuth } from '@/src/auth/AuthProvider';
import type { ArtworkDiet } from '@/src/data/dietaryArtwork';
import { getDietPreference } from '@/src/utils/dietPreference';

/** Refresh promotional imagery after Dietary Choices changes, within its account. */
export function useDietaryArtwork(): ArtworkDiet {
  const { session, ready } = useAuth();
  const owner = session?.user.id ?? null;
  const [selection, setSelection] = useState<{ owner: string | null; diet: ArtworkDiet }>({ owner: null, diet: 'vegan' });

  useFocusEffect(useCallback(() => {
    let focused = true;
    // Plant-only imagery is safe while preferences are unknown or unavailable.
    setSelection({ owner, diet: 'vegan' });
    if (ready && owner) {
      void Promise.all([getDietPreference(), getDietaryRestrictions()]).then(async ([preference, restrictions]) => {
        await assertAccount(owner);
        if (!focused) return;
        const tags = [...restrictions.dietaryTags, ...restrictions.allergenTags].map(tag => tag.trim().toLowerCase());
        const diet: ArtworkDiet = tags.includes('vegan') ? 'vegan'
          : preference === 'veg' || tags.includes('vegetarian') ? 'vegetarian'
          : preference === 'nonveg' ? 'mixed' : 'vegan';
        setSelection({ owner, diet });
      }).catch(() => {
        if (focused) setSelection({ owner, diet: 'vegan' });
      });
    }
    return () => { focused = false; };
  }, [owner, ready]));

  // An account switch must never briefly reuse another account's mixed artwork.
  return ready && selection.owner === owner ? selection.diet : 'vegan';
}
