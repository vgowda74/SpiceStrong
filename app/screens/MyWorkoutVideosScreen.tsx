import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { exploreCategoryForVideo } from '@/services/workoutVideoLibraryService';

/** Keep older import/share links working after consolidating the library. */
export default function MyWorkoutVideosScreen() {
  const { category } = useLocalSearchParams<{ category?: string }>();
  return <Redirect href={typeof category === 'string'
    ? { pathname: '/screens/DiscoverWorkoutsScreen', params: { category: exploreCategoryForVideo(category) } }
    : '/screens/DiscoverWorkoutsScreen'} />;
}
