import { NUTRIENT_STYLE, calorieRingColor } from '@/src/theme/nutrition';
import { HeaderFrame } from '@/components/HeaderFrame';
import { BackButton } from '@/components/BackButton';
import { Typography } from '@/src/theme/typography';
import { cardDepth, cardAccent } from '@/src/theme/cardDepth';
import { assertAccount, listRecords } from '@/services/accountData';
import { peekProgressSummary, readProgressSummary, type ProgressSnapshot } from '@/services/progressSummaryService';
import { captureProgressPhoto, getProgressPhotoThisWeek, readProgressPhotos, type ProgressPhoto } from '@/services/progressPhotoService';
import { BrandLockup, BrandName } from '@/components/BrandName';
import { useSharePalette } from '@/src/theme/shareTheme';
import { useThemedStyles, useAppThemeColor, useAppTheme } from '@/src/theme/AppTheme';
import { useAuth } from '@/src/auth/AuthProvider';
/**
 * ProgressReportScreen.tsx — SpiceStrong
 * Weekly/Monthly progress report with side-by-side comparison.
 * - Current vs Previous period macros
 * - Body stats trend (weight, body fat)
 * - Before/After photos
 * - AI weekly summary
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProcessingRing } from '../../components/ProcessingRing';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import {
  Alert,
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import ViewShot from 'react-native-view-shot';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { getMealsForRange, isMealConsumed, type MealPlanEntry } from '../../services/mealPlanService';
import { getRecipeById, getCompletionStats } from '../../src/store/recipes';
import { calculateMacroTargets, getFitnessProfile, getBodyStatsHistory, type FitnessProfile, type BodyStatsEntry, type MacroTargets } from '../../services/fitnessProfileService';
import { PremiumScreen } from '../../components/PremiumScreen';
import { HomeButton } from '../../components/HomeButton';
import { invokeAnthropicMessages } from '../../services/anthropicService';
import { BodyMeasurementsPanel } from '@/components/BodyMeasurementsPanel';
import { BodyProgressPhotosCard } from '@/components/BodyProgressPhotosCard';
import { BodyProgressSummary } from '@/components/BodyProgressSummary';
import { ProgressAchievementCard } from '@/components/ProgressAchievementCard';
import { getWorkoutVideoCompletions, type WorkoutVideoCompletion } from '@/services/workoutVideoCompletionService';
import { watchWorkoutHealthMetrics } from '@/services/workoutHealthMetrics';
import { WorkoutActivitySummary, WorkoutProgressCharts, type WorkoutProgressRange } from '@/components/workouts/WorkoutProgressCharts';
import { meditationSummary } from '@/src/workouts/meditation';
import type { WorkoutSession } from '@/src/workouts/types';

const ORANGE = '#8F3A1F';
const SURFACE = 'rgba(248,241,232,0.08)';
const BORDER = 'rgba(248,241,232,0.12)';
const GREEN = '#22C55E';
const RED = '#EF4444';

type Period = WorkoutProgressRange;
type ProgressSection = 'nutrition' | 'training' | 'body';
type NutritionAssessmentEntry = { status: 'ready'; summary: string } | { status: 'error'; message: string };
type NutritionAssessmentView = NutritionAssessmentEntry | { status: 'loading' };
// In-memory only: revisiting this report in the same app session reuses work.
const nutritionAssessmentCache = new Map<string, NutritionAssessmentEntry>();
const nutritionAssessmentRequests = new Map<string, Promise<string>>();
let nutritionAssessmentOwner: string | undefined;
const PERIODS: readonly Period[] = ['7D', '30D', '6M', '12M', 'All'];
const PERIOD_DAYS: Record<Exclude<Period, 'All'>, number> = { '7D': 7, '30D': 30, '6M': 183, '12M': 365 };
const periodName = (period: Period) => ({ '7D': '7-day', '30D': '30-day', '6M': '6-month', '12M': '12-month', All: 'all-time' })[period];
const shiftDate = (date: Date, days: number) => { const shifted = new Date(date); shifted.setDate(shifted.getDate() + days); return shifted; };

interface PeriodStats {
  avgCalories: number;
  avgProteinG: number;
  avgCarbsG: number;
  avgFatG: number;
  avgRating: number;
  daysTracked: number;
  proteinGoalHits: number;
  totalDays: number;
  dailyReports: DailyProgressReport[];
}

interface MacroDiff {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

interface DailyProgressReport {
  date: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  diff: MacroDiff;
  rating: number;
  tracked: boolean;
}

function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getFallbackTargets(prof: FitnessProfile | null): MacroTargets {
  if (prof) return calculateMacroTargets(prof);
  return { calories: 2000, proteinG: 130, carbsG: 200, fatG: 70, tdee: 2000, bmr: 1600 };
}

function scoreCloseness(actual: number, target: number, tolerance: number): number {
  const safeTarget = Math.max(target, 1);
  const missRatio = Math.max(0, Math.abs(actual - target) / safeTarget - tolerance);
  return Math.max(0, Math.round(100 - missRatio * 160));
}

function scoreAtLeast(actual: number, target: number, tolerance: number): number {
  const safeTarget = Math.max(target, 1);
  const missRatio = Math.max(0, (target - actual) / safeTarget - tolerance);
  return Math.max(0, Math.round(100 - missRatio * 180));
}

function calculateDailyRating(day: Omit<DailyProgressReport, 'diff' | 'rating' | 'tracked'>, targets: MacroTargets): number {
  if (day.calories <= 0) return 0;
  const calorieScore = scoreCloseness(day.calories, targets.calories, 0.08);
  const proteinScore = scoreAtLeast(day.proteinG, targets.proteinG, 0.05);
  const carbsScore = scoreCloseness(day.carbsG, targets.carbsG, 0.18);
  const fatScore = scoreCloseness(day.fatG, targets.fatG, 0.18);

  return Math.round(
    calorieScore * 0.35 +
    proteinScore * 0.35 +
    carbsScore * 0.15 +
    fatScore * 0.15
  );
}

function getRatingLabel(rating: number): string {
  if (rating >= 90) return 'Elite';
  if (rating >= 80) return 'Strong';
  if (rating >= 70) return 'Solid';
  if (rating >= 60) return 'Building';
  return 'Reset';
}

function formatDiff(value: number, unit = ''): string {
  if (value === 0) return `0${unit}`;
  return `${value > 0 ? '+' : ''}${value}${unit}`;
}

function useProgressReportStyles() {
  const { cardStyle: selectedCardStyle } = useAppTheme();
  const themed = useThemedStyles(baseStyles);
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const surface = light ? '#FFFFFF' : '#1D1814';
  return { ...themed,
    macroAverageCard: { ...themed.macroAverageCard, backgroundColor: surface, ...cardDepth(theme, selectedCardStyle) },
    bodyTrendCard: { ...themed.bodyTrendCard, backgroundColor: surface, ...cardDepth(theme, selectedCardStyle) },
    comparisonCard: { ...themed.comparisonCard, ...cardDepth(theme, selectedCardStyle) },
    ratingCard: { ...themed.ratingCard, backgroundColor: surface, ...cardDepth(theme, selectedCardStyle) },
    dailyCard: { ...themed.dailyCard, ...cardDepth(theme, selectedCardStyle) },
    bodyCard: { ...themed.bodyCard, ...cardDepth(theme, selectedCardStyle) },
    assessmentButton: { ...themed.assessmentButton, backgroundColor: surface, ...cardDepth(theme, selectedCardStyle) },
    macroAverageItem: { ...themed.macroAverageItem, backgroundColor: light ? '#F3F6FA' : '#29231E' },
  };
}

function MacroAverageRings({ stats, targets, period }: { stats: PeriodStats; targets: MacroTargets; period: Period }) {
  const styles = useProgressReportStyles();
  const { theme } = useAppTheme();
  const metrics = [
    { label: 'Calories', value: stats.avgCalories, target: targets.calories, unit: 'cal', color: calorieRingColor(theme === 'performance'), icon: 'flame' as const },
    { label: 'Protein', value: stats.avgProteinG, target: targets.proteinG, unit: 'g', ...NUTRIENT_STYLE.proteinG },
    { label: 'Carbs', value: stats.avgCarbsG, target: targets.carbsG, unit: 'g', ...NUTRIENT_STYLE.carbsG },
    { label: 'Fat', value: stats.avgFatG, target: targets.fatG, unit: 'g', ...NUTRIENT_STYLE.fatG },
  ];
  return <View style={styles.macroAverageCard}>
    <Text style={styles.cardTitle}>Daily averages · {period}</Text>
    <View style={styles.macroAverageGrid}>
      {metrics.map(metric => {
        const size = 42;
        const stroke = 5;
        const radius = (size - stroke) / 2;
        const circumference = 2 * Math.PI * radius;
        const progress = metric.target > 0 ? Math.min(1, metric.value / metric.target) : 0;
        return <View key={metric.label} style={styles.macroAverageItem}>
          <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
              <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={theme === 'performance' ? '#F0F0F2' : '#352C25'} strokeWidth={stroke} />
              {progress > 0 && <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={metric.color} strokeWidth={stroke}
                strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - progress)} strokeLinecap="round" rotation={-90} origin={`${size / 2},${size / 2}`} />}
            </Svg>
            <Ionicons name={metric.icon} size={17} color={metric.color} />
          </View>
          <Text style={styles.macroAverageValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{metric.value.toLocaleString()}</Text>
          <Text style={styles.macroAverageLabel} numberOfLines={1}>{metric.label}</Text>
          <Text style={styles.macroAverageUnit} numberOfLines={1}>{metric.unit}/day</Text>
          <Text style={styles.macroAverageTarget} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>Target {Math.round(metric.target).toLocaleString()}</Text>
        </View>;
      })}
    </View>
  </View>;
}

function trainingCompletion(history: WorkoutSession[], videos: WorkoutVideoCompletion[], period: Period) {
  const now = new Date();
  // Include the whole first calendar day, as the nutrition report does.
  const cutoff = period === 'All' ? 0 : shiftDate(now, -PERIOD_DAYS[period] + 1).setHours(0, 0, 0, 0);
  const attempts = history.filter(session => {
    if (session.status !== 'completed' && session.status !== 'incomplete') return false;
    const finished = new Date(session.finishedAt ?? session.startedAt).getTime();
    return Number.isFinite(finished) && finished >= cutoff && finished <= now.getTime();
  });
  const firstDay = period === 'All' ? '' : formatDate(new Date(cutoff));
  const today = formatDate(now);
  const completedVideos = videos.filter(video => video.completedDate >= firstDay && video.completedDate <= today
    && Date.parse(video.completedAt) <= now.getTime());
  const completedSessions = attempts.filter(session => session.status === 'completed');
  const videoCount = completedVideos.length;
  const completed = completedSessions.length + videoCount;
  const total = attempts.length + videoCount;
  const meditation = meditationSummary(completedVideos);
  const sessionCounts = [
    { label: 'Strength + Cardio', count: completedSessions.filter(session => session.plan.workoutType !== 'running').length
        + completedVideos.filter(video => ['strength', 'cardio', 'calisthenics'].includes(video.category)).length },
    { label: 'Yoga', count: completedVideos.filter(video => video.category === 'yoga').length },
    { label: 'Meditation', count: meditation.completed },
    ...[
      { label: 'Running', count: completedSessions.filter(session => session.plan.workoutType === 'running').length
          + completedVideos.filter(video => video.category === 'running').length },
      { label: 'Other', count: completedVideos.filter(video => !['strength', 'cardio', 'calisthenics', 'running', 'yoga', 'meditation'].includes(video.category)).length },
    ].filter(category => category.count > 0),
  ];
  // Video health is mirrored onto its explicit completion. Do not add the raw
  // tracking run again, or mix in all-day active energy from Cal Tracker.
  const recordedCalories = [...completedSessions, ...completedVideos]
    .map(workout => watchWorkoutHealthMetrics(workout.healthMetrics)?.activeCalories)
    .filter((calories): calories is number => calories !== undefined);
  const calories = {
    totalKcal: recordedCalories.length ? recordedCalories.reduce((sum, value) => sum + value, 0) : null,
    recordedWorkouts: recordedCalories.length,
    totalWorkouts: completed,
  };
  return { progress: total ? completed / total : null, completed, total, videoCount, calories, sessionCounts,
    meditationSeconds: meditation.seconds };
}

function bodyGoalProgress(profile: FitnessProfile | null, history: BodyStatsEntry[], period: Period): { progress: number | null; caption: string; detail: string } {
  const target = profile?.targetWeightKg;
  if (typeof target !== 'number' || !Number.isFinite(target) || target <= 0) {
    return { progress: null, caption: 'Set a weight goal', detail: 'Save a target weight in Fitness Goals to see your weight-goal progress.' };
  }
  const today = formatDate(new Date());
  const byDate = new Map<string, BodyStatsEntry>();
  for (const entry of history) {
    if (typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || entry.date > today ||
      typeof entry.weightKg !== 'number' || !Number.isFinite(entry.weightKg) || entry.weightKg <= 0) continue;
    const date = new Date(`${entry.date}T12:00:00`);
    if (!Number.isFinite(date.getTime()) || formatDate(date) !== entry.date) continue;
    const previous = byDate.get(entry.date);
    const timestamp = Number.isFinite(entry.timestamp) ? entry.timestamp : 0;
    if (!previous || timestamp > (Number.isFinite(previous.timestamp) ? previous.timestamp : 0)) byDate.set(entry.date, entry);
  }
  const saved = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (saved.length < 2) return { progress: null, caption: 'Add another weight check-in', detail: 'Record your weight on two different days to see progress.' };
  const baseline = saved[0];
  const cutoff = period === 'All' ? '' : formatDate(shiftDate(new Date(), -PERIOD_DAYS[period] + 1));
  const inRange = saved.filter(entry => entry.date >= cutoff);
  const latest = inRange[inRange.length - 1];
  if (!latest) return { progress: null, caption: 'Add a weight check-in in this range', detail: `Your all-time starting weight was saved on ${baseline.date}. No saved weight is available in this range.` };
  const changeNeeded = baseline.weightKg - target;
  const fraction = changeNeeded === 0 ? latest.weightKg === target ? 1 : null : (baseline.weightKg - latest.weightKg) / changeNeeded;
  const progress = fraction !== null && Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : null;
  const lbs = (value: number) => Number((value * 2.20462).toFixed(1));
  return { progress,
    caption: progress === null ? 'Review your weight goal' : `${lbs(latest.weightKg)} lb current · ${lbs(target)} lb goal`,
    detail: `Starting weight: ${lbs(baseline.weightKg)} lb on ${baseline.date}. Latest: ${latest.date}.${progress === null ? ' Your target matches your starting weight.' : ''}` };
}

function NutritionProgressSummary({ stats, period, loading }: { stats: PeriodStats | null; period: Period; loading: boolean }) {
  const styles = useProgressReportStyles(); const themeColor = useAppThemeColor();
  const { width } = useWindowDimensions();
  const ringSize = Math.max(48, Math.min(72, (width - 88) / 3));
  const ready = !loading && stats !== null;
  const adherence = ready && stats.daysTracked > 0 ? Math.round(stats.proteinGoalHits / stats.daysTracked * 100) : 0;
  const rating = ready ? stats.avgRating : null;
  const items = [
    { label: 'Protein\nGoal Hit', value: ready ? `${stats.proteinGoalHits}/${stats.daysTracked}` : '—' },
    { label: 'Adherence', value: ready ? `${adherence}%` : '—' },
  ];
  return <View style={[styles.ratingCard, styles.nutritionOverviewCard]}>
    <View style={styles.nutritionOverviewHeader}>
      <Text accessibilityRole="header" style={styles.ratingEyebrow}>Overall nutrition progress</Text>
      <Text style={styles.overallProgressDetail}>{loading ? 'Loading…' : periodName(period)}</Text>
    </View>
    <View style={styles.nutritionOverviewMetrics}>
      {items.map(item => <View key={item.label} style={styles.nutritionOverviewItem} accessible accessibilityLabel={`${item.label.replace('\n', ' ')}: ${item.value}`}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.nutritionOverviewValue}>{item.value}</Text>
        <Text style={styles.nutritionOverviewLabel}>{item.label}</Text>
      </View>)}
      <View style={styles.nutritionOverviewItem}>
        <View style={{ width: ringSize, height: ringSize }} accessible accessibilityRole={rating === null ? 'text' : 'progressbar'}
          accessibilityLabel="Weighted nutrition rating"
          accessibilityValue={rating === null ? { text: loading ? 'Loading progress' : 'Progress unavailable' } : { min: 0, max: 100, now: rating, text: `${rating} out of 100` }}>
          <Svg width={ringSize} height={ringSize} viewBox="0 0 112 112" accessible={false}>
            <Circle cx={56} cy={56} r={48} fill="none" stroke={themeColor('rgba(248,241,232,0.14)')} strokeWidth={8} />
            {rating !== null && rating > 0 && <Circle cx={56} cy={56} r={48} fill="none" stroke={themeColor('#E85D26')} strokeWidth={8}
              strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 48}`}
              strokeDashoffset={2 * Math.PI * 48 * (1 - Math.min(1, Math.max(0, rating / 100)))} rotation={-90} origin="56,56" />}
          </Svg>
          <View pointerEvents="none" style={styles.nutritionOverviewGaugeCenter}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.nutritionOverviewScore}>
              {rating === null ? '—' : <>{rating}<Text style={styles.nutritionOverviewMaximum}>/100</Text></>}
            </Text>
          </View>
        </View>
        <Text style={styles.nutritionOverviewLabel}>Weighted rating</Text>
      </View>
    </View>
  </View>;
}

const BODY_TREND_METRICS = [
  { field: 'weightKg', label: 'Weight', color: '#FFD500', unit: 'lb' },
  { field: 'bodyFatPercent', label: 'Body Fat', color: '#50BDF2', unit: '%' },
  { field: 'upperArmCm', label: 'Biceps', color: '#E252AF', unit: 'in' },
  { field: 'abdomenCm', label: 'Abs', color: '#39CF67', unit: 'in' },
  { field: 'waistCm', label: 'Waist', color: '#F29A75', unit: 'in' },
  { field: 'chestCm', label: 'Chest', color: '#50BDF2', unit: 'in' },
  { field: 'shouldersCm', label: 'Shoulders', color: '#A397FF', unit: 'in' },
  { field: 'thighCm', label: 'Thigh', color: '#7DD3A4', unit: 'in' },
  { field: 'calfCm', label: 'Calf', color: '#D2F34E', unit: 'in' },
  { field: 'hipCm', label: 'Hips', color: '#F1B34C', unit: 'in' },
] as const;

function BodyMeasurementTrendCharts({ history, period }: { history: BodyStatsEntry[]; period: Period }) {
  const styles = useProgressReportStyles();
  const { theme } = useAppTheme();
  const light = theme === 'performance';
  const cutoff = period === 'All' ? 0 : shiftDate(new Date(), -PERIOD_DAYS[period] + 1).setHours(0, 0, 0, 0);
  return <View style={{ gap: 12 }}>
    <Text style={styles.cardTitle}>Body Measurement Trends</Text>
    <Text style={styles.bodyIntro}>Each chart uses measurements saved during the selected range.</Text>
    {BODY_TREND_METRICS.map(metric => {
      const byDate = new Map<string, BodyStatsEntry>();
      history.filter(entry => new Date(`${entry.date}T00:00:00`).getTime() >= cutoff && typeof entry[metric.field] === 'number'
        && (metric.field !== 'weightKg' || entry.weightKg > 0)).forEach(entry => {
        const previous = byDate.get(entry.date);
        if (!previous || entry.timestamp > previous.timestamp) byDate.set(entry.date, entry);
      });
      const entries = [...byDate.values()].sort((a, b) => new Date(`${a.date}T00:00:00`).getTime() - new Date(`${b.date}T00:00:00`).getTime());
      const points = entries.map(entry => {
        const raw = entry[metric.field] as number;
        const value = metric.field === 'weightKg' ? raw * 2.20462 : metric.unit === 'in' ? raw / 2.54 : raw;
        return { date: entry.date, value };
      });
      const values = points.map(point => point.value);
      const min = values.length ? Math.min(...values) : 0;
      const max = values.length ? Math.max(...values) : 0;
      const span = max - min || Math.max(max * 0.08, 1);
      const graphPoints = points.map((point, index) => ({
        x: points.length === 1 ? 150 : 14 + index / (points.length - 1) * 272,
        y: 82 - ((point.value - min) / span) * 62,
      }));
      const latest = points[points.length - 1];
      const metricColor = cardAccent(theme);
      return <View key={metric.field} style={styles.bodyTrendCard}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text style={styles.bodyTrendTitle}>{metric.label}</Text>
          <Text style={[styles.bodyTrendValue, { color: metricColor }]}>{latest ? `${Number(latest.value.toFixed(1))} ${metric.unit}` : '—'}</Text>
        </View>
        {points.length ? <>
          <Svg width="100%" height={104} viewBox="0 0 300 100" accessible={false}>
            <Line x1={12} x2={288} y1={86} y2={86} stroke={light ? '#CBD5E1' : 'rgba(255,255,255,0.16)'} />
            {graphPoints.length > 1 && <Polyline points={graphPoints.map(point => `${point.x},${point.y}`).join(' ')} fill="none" stroke={metricColor} strokeWidth={3} />}
            {graphPoints.map((point, index) => <Circle key={`${points[index].date}-${index}`} cx={point.x} cy={point.y} r={4.5} fill={metricColor} />)}
          </Svg>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: -8 }}>
            <Text style={[styles.bodyTrendDate, light && { color: '#46566B' }]}>{points[0].date}</Text>
            <Text style={[styles.bodyTrendDate, light && { color: '#46566B' }]}>{points.length > 1 ? points[points.length - 1].date : '1 reading'}</Text>
          </View>
        </> : <Text style={[styles.bodyTrendEmpty, light && { color: '#46566B' }]}>No {metric.label.toLowerCase()} readings in this range.</Text>}
      </View>;
    })}
  </View>;
}

function getProgressMotivation(stats: PeriodStats): string {
  if (stats.daysTracked === 0) return 'Start with one tracked meal today. Momentum begins with a single honest rep.';
  const adherence = Math.round((stats.proteinGoalHits / Math.max(stats.daysTracked, 1)) * 100);
  if (stats.avgRating >= 85) return 'Strong week. You are turning discipline into proof.';
  if (adherence >= 75) return 'Protein consistency is carrying your progress. Keep showing up.';
  if (stats.daysTracked >= Math.ceil(stats.totalDays * 0.6)) return 'The habit is alive. Tighten one meal and the numbers will follow.';
  return 'No reset is wasted. Win the next meal and rebuild the streak.';
}

function getBodySlideStats(profile: FitnessProfile | null, bodyHistory: BodyStatsEntry[], period: Period) {
  if (!profile) return null;
  const now = new Date();
  const daysBack = period === 'All' ? undefined : PERIOD_DAYS[period];
  const currentPeriodStart = daysBack ? shiftDate(now, -daysBack + 1) : new Date(0);
  const prevPeriodStart = daysBack ? shiftDate(currentPeriodStart, -daysBack) : new Date(0);
  const currentEntry = bodyHistory
    .filter((e) => new Date(e.date) >= currentPeriodStart)
    .sort((a, b) => b.timestamp - a.timestamp)[0];
  const prevEntry = bodyHistory
    .filter((e) => daysBack !== undefined && new Date(e.date) >= prevPeriodStart && new Date(e.date) < currentPeriodStart)
    .sort((a, b) => b.timestamp - a.timestamp)[0];

  const currentWeight = currentEntry?.weightKg ?? profile.weightKg;
  const previousWeight = prevEntry?.weightKg ?? currentWeight;
  const targetWeight = profile.targetWeightKg;
  return {
    currentWeightLbs: Math.round(currentWeight * 2.20462),
    previousWeightLbs: Math.round(previousWeight * 2.20462),
    targetWeightLbs: targetWeight ? Math.round(targetWeight * 2.20462) : null,
    bodyFatPercent: currentEntry?.bodyFatPercent ?? profile.bodyFatPercent,
  };
}

function ProgressReportShareSlide({
  period,
  currentStats,
  previousStats,
  profile,
  bodyHistory,
  photos,
  aiSummary,
}: {
  period: Period;
  currentStats: PeriodStats;
  previousStats: PeriodStats;
  profile: FitnessProfile | null;
  bodyHistory: BodyStatsEntry[];
  photos: ProgressPhoto[];
  aiSummary: string;
}) {
  const palette = useSharePalette();
  const slideStyles = {
    ...baseSlideStyles,
    cardOuter: { ...baseSlideStyles.cardOuter, backgroundColor: palette.background },
    bg: { ...baseSlideStyles.bg, backgroundColor: palette.background },
    overlay: { ...baseSlideStyles.overlay, backgroundColor: 'transparent' },
    titleBanner: { ...baseSlideStyles.titleBanner, backgroundColor: palette.banner, borderColor: palette.border },
    sectionHeader: { ...baseSlideStyles.sectionHeader, backgroundColor: palette.banner },
    coachPanel: { ...baseSlideStyles.coachPanel, backgroundColor: palette.panel },
    photoPanel: { ...baseSlideStyles.photoPanel, backgroundColor: palette.panel, borderColor: palette.photoBorder },
    metricCard: { ...baseSlideStyles.metricCard, backgroundColor: palette.panel, borderColor: palette.border },
    column: { ...baseSlideStyles.column, backgroundColor: palette.panel },
    ratingBadge: { ...baseSlideStyles.ratingBadge, backgroundColor: palette.panelAlt, borderColor: palette.photoBorder },
    bodySummary: { ...baseSlideStyles.bodySummary, backgroundColor: palette.panelAlt, borderColor: palette.border },
    scoreTrack: { ...baseSlideStyles.scoreTrack, backgroundColor: palette.track },
    scoreFill: { ...baseSlideStyles.scoreFill, backgroundColor: palette.accent },
    photoDate: { ...baseSlideStyles.photoDate, backgroundColor: palette.photoScrim, color: palette.photoText },
    brand: { ...baseSlideStyles.brand, color: palette.onBanner },
    title: { ...baseSlideStyles.title, color: palette.onBanner },
    sectionHeaderText: { ...baseSlideStyles.sectionHeaderText, color: palette.onBanner },
    ratingValue: { ...baseSlideStyles.ratingValue, color: palette.text },
    coachText: { ...baseSlideStyles.coachText, color: palette.text },
    photoPlaceholderText: { ...baseSlideStyles.photoPlaceholderText, color: palette.text },
    metricValue: { ...baseSlideStyles.metricValue, color: palette.text },
    macroLabel: { ...baseSlideStyles.macroLabel, color: palette.text },
    macroCurrent: { ...baseSlideStyles.macroCurrent, color: palette.text },
    bodySummaryText: { ...baseSlideStyles.bodySummaryText, color: palette.text },
    scoreDate: { ...baseSlideStyles.scoreDate, color: palette.text },
    scoreValue: { ...baseSlideStyles.scoreValue, color: palette.text },
    emptyScore: { ...baseSlideStyles.emptyScore, color: palette.text },
    footerTag: { ...baseSlideStyles.footerTag, color: palette.text },
    metricLabel: { ...baseSlideStyles.metricLabel, color: palette.secondary },
    macroPrevious: { ...baseSlideStyles.macroPrevious, color: palette.secondary },
    bodySummarySub: { ...baseSlideStyles.bodySummarySub, color: palette.secondary },
    ratingLabel: { ...baseSlideStyles.ratingLabel, color: palette.accent },
    panelEyebrow: { ...baseSlideStyles.panelEyebrow, color: palette.accent },
    motivationText: { ...baseSlideStyles.motivationText, color: palette.accent },
    footerUrl: { ...baseSlideStyles.footerUrl, color: palette.accent },
    macroRow: { ...baseSlideStyles.macroRow, borderBottomColor: palette.border },
  };
  const adherence = currentStats.daysTracked > 0
    ? Math.round((currentStats.proteinGoalHits / currentStats.daysTracked) * 100)
    : 0;
  const body = getBodySlideStats(profile, bodyHistory, period);
  const latestPhoto = photos[photos.length - 1];
  const macroRows = [
    { label: 'Calories', current: currentStats.avgCalories, previous: previousStats.avgCalories, unit: '' },
    { label: 'Protein', current: currentStats.avgProteinG, previous: previousStats.avgProteinG, unit: 'g' },
    { label: 'Carbs', current: currentStats.avgCarbsG, previous: previousStats.avgCarbsG, unit: 'g' },
    { label: 'Fat', current: currentStats.avgFatG, previous: previousStats.avgFatG, unit: 'g' },
  ];
  const bestDays = currentStats.dailyReports
    .filter((day) => day.tracked)
    .slice(-10);
  const note = aiSummary || getProgressMotivation(currentStats);

  return (
    <View style={slideStyles.cardOuter}>
      <View style={slideStyles.bg}>
        <View style={slideStyles.overlay} />
        <View style={slideStyles.headerRow}>
          <View style={slideStyles.titleBanner}>
            <BrandLockup variant="export" style={{ alignSelf: 'flex-start', backgroundColor: palette.background, borderRadius: 6, paddingHorizontal: 8 }} />
            <Text style={slideStyles.title}>{periodName(period)} Progress Report</Text>
          </View>
          <View style={slideStyles.ratingBadge}>
            <Text style={slideStyles.ratingValue}>{currentStats.avgRating}</Text>
            <Text style={slideStyles.ratingLabel}>{getRatingLabel(currentStats.avgRating)}</Text>
          </View>
        </View>

        <View style={slideStyles.heroRow}>
          <View style={slideStyles.coachPanel}>
            <Text style={slideStyles.panelEyebrow}>Coach Note</Text>
            <Text style={slideStyles.coachText} numberOfLines={4}>{note}</Text>
            <Text style={slideStyles.motivationText} numberOfLines={2}>{getProgressMotivation(currentStats)}</Text>
          </View>
          <View style={slideStyles.photoPanel}>
            {latestPhoto ? (
              <>
                <Image cachePolicy="none" source={{ uri: latestPhoto.uri }} style={slideStyles.progressPhoto} contentFit="cover" />
                <Text style={slideStyles.photoDate}>{latestPhoto.date}</Text>
              </>
            ) : (
              <View style={slideStyles.photoPlaceholder}>
                <Text style={slideStyles.photoPlaceholderText}>Progress photo ready when you are.</Text>
              </View>
            )}
          </View>
        </View>

        <View style={slideStyles.metricRow}>
          <View style={slideStyles.metricCard}>
            <Text style={slideStyles.metricValue}>{currentStats.daysTracked}/{currentStats.totalDays}</Text>
            <Text style={slideStyles.metricLabel}>Days Tracked</Text>
          </View>
          <View style={slideStyles.metricCard}>
            <Text style={[slideStyles.metricValue, { color: palette.positive }]}>{currentStats.proteinGoalHits}/{currentStats.daysTracked}</Text>
            <Text style={slideStyles.metricLabel}>Protein Hits</Text>
          </View>
          <View style={slideStyles.metricCard}>
            <Text style={slideStyles.metricValue}>{adherence}%</Text>
            <Text style={slideStyles.metricLabel}>Adherence</Text>
          </View>
          <View style={slideStyles.metricCard}>
            <Text style={slideStyles.metricValue}>{body?.currentWeightLbs ?? '--'}</Text>
            <Text style={slideStyles.metricLabel}>Current Lbs</Text>
          </View>
        </View>

        <View style={slideStyles.columnsRow}>
          <View style={slideStyles.column}>
            <View style={slideStyles.sectionHeader}>
              <Text style={slideStyles.sectionHeaderText}>Macro Momentum</Text>
            </View>
            <View style={slideStyles.sectionBody}>
              {macroRows.map((row) => {
                const diff = row.current - row.previous;
                return (
                  <View key={row.label} style={slideStyles.macroRow}>
                    <Text style={slideStyles.macroLabel}>{row.label}</Text>
                    <Text style={slideStyles.macroCurrent}>{row.current}{row.unit}</Text>
                    <Text style={slideStyles.macroPrevious}>prev {row.previous}{row.unit}</Text>
                    <Text style={[slideStyles.macroDiff, { color: diff >= 0 ? palette.positive : palette.negative }]}>{formatDiff(diff, row.unit)}</Text>
                  </View>
                );
              })}
              {body ? (
                <View style={slideStyles.bodySummary}>
                  <Text style={slideStyles.bodySummaryText}>Weight {body.currentWeightLbs} lbs</Text>
                  <Text style={slideStyles.bodySummarySub}>
                    Previous {body.previousWeightLbs} lbs{body.targetWeightLbs ? `  |  Target ${body.targetWeightLbs} lbs` : ''}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={slideStyles.column}>
            <View style={slideStyles.sectionHeader}>
              <Text style={slideStyles.sectionHeaderText}>Daily Scorecard</Text>
            </View>
            <View style={slideStyles.sectionBody}>
              {bestDays.map((day) => (
                <View key={day.date} style={slideStyles.scoreRow}>
                  <Text style={slideStyles.scoreDate}>{day.date.slice(5)}</Text>
                  <View style={slideStyles.scoreTrack}>
                    <View style={[slideStyles.scoreFill, { width: `${Math.min(day.rating, 100)}%` }]} />
                  </View>
                  <Text style={slideStyles.scoreValue}>{day.rating}</Text>
                </View>
              ))}
              {bestDays.length === 0 ? (
                <Text style={slideStyles.emptyScore}>Track meals to build your first scorecard.</Text>
              ) : null}
            </View>
          </View>
        </View>

        <View style={slideStyles.footer}>
          <Text style={slideStyles.footerTag}>Built by <BrandName /> - one strong meal at a time.</Text>
          <Text style={slideStyles.footerUrl}>www.spicestrong.app</Text>
        </View>
      </View>
    </View>
  );
}

export default function ProgressReportScreen() {
  const themeColor = useAppThemeColor();
  const styles = useProgressReportStyles();
  const router = useRouter();
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ section?: string | string[]; selection?: string | string[] }>();
  const requestedSection = params.section === 'nutrition' || params.section === 'training' || params.section === 'body'
    ? params.section : undefined;
  const routeSelection = typeof params.selection === 'string' ? params.selection : undefined;
  const insets = useSafeAreaInsets();
  const shareSlideRef = useRef<{ capture?: () => Promise<string> } | null>(null);

  const [period, setPeriod] = useState<Period>('All');
  const owner = useAuth().session?.user.id;
  const loadGeneration = useRef(0);
  const loadContext = `${owner ?? ''}:${period}:${formatDate(new Date())}`;
  const loadContextRef = useRef(loadContext);
  loadContextRef.current = loadContext;
  const [loadedContext, setLoadedContext] = useState('');
  const displayedContext = useRef('');
  const [activeSection, setActiveSection] = useState<ProgressSection>(requestedSection ?? 'nutrition');
  // A new badge tap also selects its section if the router reuses this screen.
  // Manual tab changes remain available after the navigation request is applied.
  useEffect(() => {
    if (requestedSection) setActiveSection(requestedSection);
  }, [requestedSection, routeSelection]);
  const [currentStats, setCurrentStats] = useState<PeriodStats | null>(null);
  const [previousStats, setPreviousStats] = useState<PeriodStats | null>(null);
  const [profile, setProfile] = useState<FitnessProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const reportLoading = loading || loadedContext !== loadContext;
  const [trainingLoadedContext, setTrainingLoadedContext] = useState('');
  const trainingLoading = trainingLoadedContext !== loadContext;
  const assessmentCache = useRef(nutritionAssessmentCache);
  const assessmentRequests = useRef(nutritionAssessmentRequests);
  const assessmentMounted = useRef(true);
  const [assessmentOpen, setAssessmentOpen] = useState(false);
  const [assessmentView, setAssessmentView] = useState<{ key: string; value: NutritionAssessmentView } | null>(null);
  // Only identical account, range and report inputs may reuse an assessment.
  const assessmentKey = useMemo(() => owner && currentStats && previousStats
    ? JSON.stringify([owner, period, currentStats, previousStats, profile]) : '', [owner, period, currentStats, previousStats, profile]);
  const canRequestAssessment = !!owner && focused && activeSection === 'nutrition' && !reportLoading
    && !!currentStats && currentStats.daysTracked > 0 && !!previousStats;
  const assessmentContext = useRef({ owner, key: assessmentKey, allowed: canRequestAssessment });
  assessmentContext.current = { owner, key: assessmentKey, allowed: canRequestAssessment };
  const cachedAssessment = assessmentCache.current.get(assessmentKey);
  const aiSummary = cachedAssessment?.status === 'ready' ? cachedAssessment.summary
    : assessmentView?.key === assessmentKey && assessmentView.value.status === 'ready' ? assessmentView.value.summary : '';
  const currentAssessment = cachedAssessment ?? (assessmentView?.key === assessmentKey ? assessmentView.value : undefined);
  // Format the existing assessment without changing the AI's wording.
  const summaryCopy = aiSummary.trim();
  const summaryLineEnd = summaryCopy.indexOf('\n');
  const summarySentenceEnd = summaryCopy.match(/^[\s\S]*?[.!?](?=\s|$)/)?.[0].length;
  const summaryHeadlineEnd = Math.min(summaryLineEnd > 0 ? summaryLineEnd : summaryCopy.length, summarySentenceEnd ?? summaryCopy.length);
  const summaryHeadline = summaryCopy.slice(0, summaryHeadlineEnd);
  const summaryDetails = summaryCopy.slice(summaryHeadlineEnd).trim();
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const photoInProgress = useRef(false);
  const photoRevision = useRef(0);
  const photoScreenActive = useRef(false);
  const photoOwner = useRef(owner);
  photoOwner.current = owner;
  const [addingPhoto, setAddingPhoto] = useState(false);
  const [bodyHistory, setBodyHistory] = useState<BodyStatsEntry[]>([]);
  const [workoutHistory, setWorkoutHistory] = useState<WorkoutSession[]>([]);
  const [workoutAttempts, setWorkoutAttempts] = useState<WorkoutSession[]>([]);
  const [workoutVideoCompletions, setWorkoutVideoCompletions] = useState<WorkoutVideoCompletion[]>([]);
  const [sharingReport, setSharingReport] = useState(false);
  const trainingProgress = useMemo(() => trainingCompletion(workoutAttempts, workoutVideoCompletions, period), [workoutAttempts, workoutVideoCompletions, period]);
  const bodyProgress = useMemo(() => bodyGoalProgress(profile, bodyHistory, period), [profile, bodyHistory, period]);

  useEffect(() => {
    assessmentMounted.current = true;
    return () => { assessmentMounted.current = false; };
  }, []);
  useEffect(() => {
    if (nutritionAssessmentOwner !== owner) {
      assessmentCache.current.clear();
      nutritionAssessmentOwner = owner;
    }
    setAssessmentView(null);
    setAssessmentOpen(false);
  }, [owner]);
  useEffect(() => { setAssessmentOpen(false); }, [assessmentKey, activeSection]);

  const closeAssessment = () => setAssessmentOpen(false);
  // This function is called only by the assessment button and its explicit Retry.
  const openAssessment = (retry = false) => {
    if (!canRequestAssessment || !owner || !currentStats || !previousStats || !photoScreenActive.current) return;
    const key = assessmentKey;
    const requestOwner = owner;
    const currentS = currentStats, previousS = previousStats, prof = profile;
    const current = () => assessmentMounted.current && photoScreenActive.current
      && assessmentContext.current.owner === requestOwner && assessmentContext.current.key === key && assessmentContext.current.allowed;
    setAssessmentOpen(true);
    const cached = assessmentCache.current.get(key);
    if (cached?.status === 'ready' || (cached?.status === 'error' && !retry)) {
      setAssessmentView({ key, value: cached });
      return;
    }
    if (cached?.status === 'error') assessmentCache.current.delete(key);
    setAssessmentView({ key, value: { status: 'loading' } });
    const remember = (entry: NutritionAssessmentEntry) => {
      if (nutritionAssessmentOwner !== requestOwner) return;
      assessmentCache.current.set(key, entry);
      // Bound this screen's memory without persisting account nutrition data.
      while (assessmentCache.current.size > 12) {
        const oldest = assessmentCache.current.keys().next().value;
        if (oldest === undefined) break;
        assessmentCache.current.delete(oldest);
      }
    };
    let request = assessmentRequests.current.get(key);
    if (!request) {
      const pending = (async () => {
        try {
          await assertAccount(requestOwner);
          // A blur/account/range/data change before admission must not spend.
          if (!current()) throw new Error('assessment-context-changed');
          const data = await invokeAnthropicMessages<{ content?: { text?: string }[] }>({
            model: 'claude-sonnet-4-6',
            max_tokens: 200,
            messages: [{ role: 'user', content: `Fitness coach — give a 2-3 sentence ${periodName(period)} progress report. Be encouraging but honest.

Selected range: ${currentS.avgCalories} calories/day average, ${currentS.avgProteinG}g protein/day average, tracked ${currentS.daysTracked}/${currentS.totalDays} days, hit protein goal ${currentS.proteinGoalHits}/${currentS.daysTracked} tracked days.
${period === 'All' ? '' : `Previous matching range: ${previousS.avgCalories} calories/day average, ${previousS.avgProteinG}g protein/day average, tracked ${previousS.daysTracked}/${previousS.totalDays} days.`}
${prof ? `Goal: ${prof.goal}, Target: ~${Math.round(prof.weightKg * 2)}g protein/day` : ''}

Start with a grade emoji (🅰️ 🅱️ 🆎 etc). Mention specific improvements or concerns.` }],
          });
          await assertAccount(requestOwner);
          const summary = data.content?.[0]?.text?.trim();
          if (!summary) throw new Error('assessment-response-empty');
          // A completed request may be reused after closing or revisiting the
          // same report, but it cannot populate another account's cache.
          remember({ status: 'ready', summary });
          return summary;
        } catch (error) {
          if (!(error instanceof Error && error.message === 'assessment-context-changed')) {
            remember({ status: 'error', message: 'Could not prepare your assessment. Please try again when you are ready.' });
          }
          throw error;
        }
      })();
      // Register synchronously before another tap can start a duplicate request.
      assessmentRequests.current.set(key, pending);
      const release = () => { if (assessmentRequests.current.get(key) === pending) assessmentRequests.current.delete(key); };
      void pending.then(release, release);
      request = pending;
    }
    void request.then(summary => {
      if (current()) setAssessmentView({ key, value: { status: 'ready', summary } });
    }, () => {
      if (current()) setAssessmentView({ key, value: { status: 'error', message: 'Could not prepare your assessment. Please try again when you are ready.' } });
    });
  };

  const loadData = useCallback(async () => {
    const generation = ++loadGeneration.current;
    const context = `${owner ?? ''}:${period}:${formatDate(new Date())}`;
    const current = () => photoScreenActive.current && loadGeneration.current === generation && loadContextRef.current === context;
    const retainingReport = displayedContext.current === context;
    setLoading(!retainingReport);
    if (!retainingReport) {
      setTrainingLoadedContext('');
      setCurrentStats(null);
      setPreviousStats(null);
      setProfile(null);
      setWorkoutHistory([]);
      setWorkoutAttempts([]);
      setWorkoutVideoCompletions([]);
      setBodyHistory([]);
      setPhotos([]);
    }
    if (!owner) {
      if (current()) { setLoadedContext(context); setTrainingLoadedContext(context); setLoading(false); }
      return;
    }

    // Local photos never hold the report's data spinner.
    const photosAtRevision = photoRevision.current;
    void readProgressPhotos(owner).then(async saved => {
      await assertAccount(owner);
      if (current() && photoRevision.current === photosAtRevision) setPhotos(saved);
    }).catch(() => {});

    try {
    const today = new Date();
    const todayKey = formatDate(today);
    const daysBack = period === 'All' ? undefined : PERIOD_DAYS[period];
    const currentStart = daysBack ? formatDate(shiftDate(today, -daysBack + 1)) : '2000-01-01';
    const previousStart = daysBack ? formatDate(shiftDate(today, -daysBack * 2 + 1)) : currentStart;
    const currentDates = daysBack
      ? Array.from({ length: daysBack }, (_, index) => formatDate(shiftDate(today, -daysBack + 1 + index)))
      : [];
    const previousDates = daysBack
      ? Array.from({ length: daysBack }, (_, index) => formatDate(shiftDate(today, -daysBack * 2 + 1 + index)))
      : [];

    const publishSummary = async (snapshot: ProgressSnapshot, prof: FitnessProfile | null) => {
      const dates = [...currentDates];
      if (period === 'All') {
        const firstDay = snapshot.days.find(day => day.nutrition.consumedEntries > 0)?.day ?? todayKey;
        const first = new Date(`${firstDay}T00:00:00`);
        // Step over civil dates rather than dividing by milliseconds across DST.
        for (let day = first; formatDate(day) <= todayKey; day = shiftDate(day, 1)) dates.push(formatDate(day));
      }
      const byDay = new Map<string, MealPlanEntry[]>();
      for (const day of snapshot.days) byDay.set(day.day, [{
        id: `summary:${day.day}`, date: day.day, slot: 'others', recipeId: '', recipeName: '', proteinName: '', proteinEmoji: '',
        consumptionStatus: 'consumed', nutritionSnapshot: JSON.stringify(day.nutrition),
      }]);
      const [currentS, previousS] = await Promise.all([
        calculatePeriodStats(dates, prof, byDay, getRecipeById),
        calculatePeriodStats(previousDates, prof, byDay, getRecipeById),
      ]);
      if (!current()) return;
      snapshot.profile = prof;
      setProfile(prof); setCurrentStats(currentS); setPreviousStats(previousS);
      setWorkoutAttempts(snapshot.workouts);
      setWorkoutHistory(snapshot.workouts.filter(session => session.status === 'completed').sort((a,b) => b.startedAt.localeCompare(a.startedAt)));
      setWorkoutVideoCompletions(snapshot.videos); setBodyHistory(snapshot.measurements);
      displayedContext.current = context;
      setLoadedContext(context); setTrainingLoadedContext(context); setLoading(false);
    };
    const summaryFrom = period === 'All' ? currentStart : previousStart;
    const cachedSummary = peekProgressSummary(owner, summaryFrom, todayKey);
    const summaryRequest = readProgressSummary(owner, summaryFrom, todayKey);
    // Attach immediately so a slower profile read cannot leave a rejected
    // summary promise temporarily unhandled.
    const guardedSummary = summaryRequest.then(value => ({ value }), error => ({ error }));
    if (cachedSummary?.profile !== undefined) await publishSummary(cachedSummary, cachedSummary.profile);
    const profForSummary = await getFitnessProfile(owner);
    if (!current()) return;
    if (cachedSummary) await publishSummary(cachedSummary, profForSummary);
    const result = await guardedSummary;
    if ('error' in result) throw result.error;
    const preparedSummary = result.value;
    if (!current()) return;
    if (preparedSummary) {
      await publishSummary(preparedSummary, profForSummary);
      return;
    }

    // Publish training as soon as its own records arrive, independently of meals,
    // body measurements, and recipe-based nutrition calculations.
    const trainingRequest = Promise.all([
      listRecords<WorkoutSession>(owner, 'workout_session'),
      getWorkoutVideoCompletions(owner),
    ]).then(async ([workoutRecords, videoCompletions]) => {
      await assertAccount(owner);
      if (!current()) return;
      const workoutRows = workoutRecords.map(record => record.value).filter(session => session && (session.status === 'completed' || session.status === 'incomplete'));
      setWorkoutHistory(workoutRows.filter(session => session.status === 'completed').sort((a, b) => b.startedAt.localeCompare(a.startedAt)));
      setWorkoutAttempts(workoutRows);
      setWorkoutVideoCompletions(videoCompletions);
      setTrainingLoadedContext(context);
    }).catch(error => {
      if (current()) setTrainingLoadedContext(context);
      throw error;
    });
    const [prof, rows, history] = await Promise.all([
      Promise.resolve(profForSummary),
      getMealsForRange(period === 'All' ? currentStart : previousStart, todayKey, { includePhotos: false }),
      getBodyStatsHistory(owner),
      trainingRequest,
    ]);
    if (!current()) return;
    const byDay = new Map<string, MealPlanEntry[]>();
    for (const row of rows) {
      const day = byDay.get(row.date);
      if (day) day.push(row); else byDay.set(row.date, [row]);
    }
    if (period === 'All') {
      const recordedDates = rows.filter(isMealConsumed).map(row => row.date).filter(date => date <= todayKey).sort();
      const firstDate = recordedDates[0] ?? todayKey;
      const start = new Date(`${firstDate}T00:00:00`);
      const days = Math.max(1, Math.floor((new Date(`${todayKey}T00:00:00`).getTime() - start.getTime()) / 86400000) + 1);
      currentDates.push(...Array.from({ length: days }, (_, index) => formatDate(shiftDate(start, index))));
    }
    const recipes = new Map<string, ReturnType<typeof getRecipeById>>();
    const readRecipe = (id: string) => {
      if (!current()) return Promise.resolve(null);
      let request = recipes.get(id);
      if (!request) { request = getRecipeById(id); recipes.set(id, request); }
      return request;
    };
    const [currentS, previousS] = await Promise.all([
      calculatePeriodStats(currentDates, prof, byDay, readRecipe),
      period === 'All'
        ? Promise.resolve<PeriodStats>({ avgCalories: 0, avgProteinG: 0, avgCarbsG: 0, avgFatG: 0, avgRating: 0, daysTracked: 0, proteinGoalHits: 0, totalDays: 0, dailyReports: [] })
        : calculatePeriodStats(previousDates, prof, byDay, readRecipe),
    ]);
    await assertAccount(owner);
    if (!current()) return;
    setProfile(prof);
    setCurrentStats(currentS);
    setPreviousStats(previousS);

    setBodyHistory(history);
    displayedContext.current = context;
    setLoadedContext(context);
    setLoading(false);

    } catch {
      if (current()) {
        setLoadedContext(context);
        setLoading(false);
        Alert.alert('Could not load progress', 'Check your connection and try again.');
      }
    }
  }, [owner, period]);

  useFocusEffect(useCallback(() => {
    photoScreenActive.current = true;
    void loadData();
    return () => {
      photoScreenActive.current = false;
      loadGeneration.current += 1;
      if (assessmentMounted.current) setAssessmentOpen(false);
    };
  }, [loadData]));

  async function calculatePeriodStats(dates: string[], prof: FitnessProfile | null, byDay: Map<string, MealPlanEntry[]>, readRecipe: typeof getRecipeById): Promise<PeriodStats> {
    let totalCal = 0, totalPro = 0, totalCarb = 0, totalFat = 0;
    let daysTracked = 0;
    let proteinGoalHits = 0;
    let ratingTotal = 0;
    const dailyReports: DailyProgressReport[] = [];
    const targets = getFallbackTargets(prof);

    for (const date of dates) {
      const entries = byDay.get(date) ?? [];

      let dayCal = 0, dayPro = 0, dayCarb = 0, dayFat = 0;
      for (const entry of entries.filter(isMealConsumed)) {
        // Check for macro override first
        try {
          const overrideStr = entry.nutritionSnapshot;
          if (overrideStr) {
            const o = JSON.parse(overrideStr);
            dayCal += o.calories || 0;
            dayPro += o.proteinG || 0;
            dayCarb += o.carbsG || 0;
            dayFat += o.fatG || 0;
            continue;
          }
        } catch {}

        // Get from recipe
        const recipe = await readRecipe(entry.recipeId);
        if (recipe) {
          const stats = getCompletionStats(recipe, '2-3 servings');
          dayCal += stats.calories;
          dayPro += stats.proteinG;
          dayCarb += stats.carbsG;
          dayFat += stats.fatG;
        }
      }

      const tracked = dayCal > 0;
      const baseDay = {
        date,
        calories: Math.round(dayCal),
        proteinG: Math.round(dayPro),
        carbsG: Math.round(dayCarb),
        fatG: Math.round(dayFat),
      };
      const rating = tracked ? calculateDailyRating(baseDay, targets) : 0;
      dailyReports.push({
        ...baseDay,
        diff: {
          calories: Math.round(dayCal - targets.calories),
          proteinG: Math.round(dayPro - targets.proteinG),
          carbsG: Math.round(dayCarb - targets.carbsG),
          fatG: Math.round(dayFat - targets.fatG),
        },
        rating,
        tracked,
      });

      if (tracked) {
        daysTracked++;
        totalCal += dayCal;
        totalPro += dayPro;
        totalCarb += dayCarb;
        totalFat += dayFat;
        ratingTotal += rating;
        if (dayPro >= targets.proteinG) proteinGoalHits++;
      }
    }

    return {
      avgCalories: dates.length > 0 ? Math.round(totalCal / dates.length) : 0,
      avgProteinG: dates.length > 0 ? Math.round(totalPro / dates.length) : 0,
      avgCarbsG: dates.length > 0 ? Math.round(totalCarb / dates.length) : 0,
      avgFatG: dates.length > 0 ? Math.round(totalFat / dates.length) : 0,
      avgRating: daysTracked > 0 ? Math.round(ratingTotal / daysTracked) : 0,
      daysTracked,
      proteinGoalHits,
      totalDays: dates.length,
      dailyReports,
    };
  }

  const receiveProgressPhotos = (saved: ProgressPhoto[]) => {
    if (!owner || photoOwner.current !== owner || !photoScreenActive.current || !assessmentMounted.current) return;
    photoRevision.current += 1;
    setPhotos(saved.filter(photo => !photo.ownerId || photo.ownerId === owner));
  };
  const addProgressPhoto = async (source: 'camera' | 'library') => {
    if (photoInProgress.current || !owner || photoOwner.current !== owner || !photoScreenActive.current) return;
    const requestOwner = owner;
    const current = () => assessmentMounted.current && photoScreenActive.current && photoOwner.current === requestOwner;
    photoInProgress.current = true;
    setAddingPhoto(true);
    try {
      const updated = await captureProgressPhoto(requestOwner, source, current);
      if (updated && current()) receiveProgressPhotos(updated);
    } catch (error) {
      if (current()) Alert.alert('Could not add progress photo', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      photoInProgress.current = false;
      if (assessmentMounted.current) setAddingPhoto(false);
    }
  };

  const chooseProgressPhoto = () => {
    if (photoInProgress.current || !photoScreenActive.current) return;
    if (!owner || photoOwner.current !== owner) {
      Alert.alert('Sign in to add a photo', 'Please sign in again, then reopen your body progress.');
      return;
    }
    const thisWeekPhoto = getProgressPhotoThisWeek(photos);
    if (thisWeekPhoto) {
      Alert.alert('One Photo Per Week', `You already added a progress photo this week (${thisWeekPhoto.date}).`);
      return;
    }
    Alert.alert('Add progress photo', 'Choose a photo or take a new one.', [
      { text: 'Take Photo', onPress: () => void addProgressPhoto('camera') },
      { text: 'Choose from Library', onPress: () => void addProgressPhoto('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  // Helper for trend arrow
  const trend = (current: number, previous: number, lowerIsBetter = false) => {
    if (previous === 0) return { arrow: '', color: themeColor('rgba(255,255,255,0.40)') };
    const diff = current - previous;
    if (Math.abs(diff) < 1) return { arrow: '→', color: themeColor('rgba(255,255,255,0.40)') };
    const isUp = diff > 0;
    const isGood = lowerIsBetter ? !isUp : isUp;
    return { arrow: isUp ? '↑' : '↓', color: themeColor(isGood ? GREEN : RED) };
  };

  const shareProgressReport = async () => {
    if (reportLoading || !currentStats || !previousStats) {
      Alert.alert('Report Not Ready', 'Your progress data is still loading.');
      return;
    }
    if (!shareSlideRef.current?.capture) {
      Alert.alert('Report Not Ready', 'Please try again in a moment.');
      return;
    }

    setSharingReport(true);
    try {
      const imageUri = await shareSlideRef.current.capture();
      if (imageUri && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(imageUri, {
          mimeType: 'image/png',
          dialogTitle: 'Share your SpiceStrong progress report',
          UTI: 'public.png',
        });
        return;
      }
      await Share.share({
        title: 'SpiceStrong Progress Report',
        message: `${periodName(period)} SpiceStrong progress: ${currentStats.avgRating}/100 rating, ${currentStats.daysTracked}/${currentStats.totalDays} days tracked, ${currentStats.proteinGoalHits}/${currentStats.daysTracked} protein hits.`,
      });
    } catch (error) {
      console.error('[SpiceStrong] Progress report share failed:', error);
      Alert.alert('Could Not Share Report', 'Please try again in a moment.');
    } finally {
      setSharingReport(false);
    }
  };

  return (
    <PremiumScreen style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <HeaderFrame style={styles.header}>
        <BackButton style={styles.backBtn} onPress={() => router.back()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} />
        <Text style={styles.headerTitle}>Progress Report</Text>
        <HomeButton />
      </HeaderFrame>

      <ScrollView key={`${activeSection}:${period}`} style={styles.reportScroller}
        contentContainerStyle={[styles.reportContent, { paddingBottom: insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
      <View style={styles.progressTabs} accessibilityRole="tablist">
        {([{ key: 'nutrition', label: 'Nutrition' }, { key: 'training', label: 'Training' }, { key: 'body', label: 'Body' }] as const).map(tab => (
          <TouchableOpacity key={tab.key} accessibilityRole="tab" accessibilityState={{ selected: activeSection === tab.key }}
            onPress={() => setActiveSection(tab.key)} style={[styles.progressTab, activeSection === tab.key && styles.progressTabActive]}>
            <Text style={[styles.progressTabText, activeSection === tab.key && styles.progressTabTextActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.rangeSelector} accessibilityRole="tablist" accessibilityLabel="Progress time range">
        {PERIODS.map(option => <TouchableOpacity key={option} accessibilityRole="tab" accessibilityState={{ selected: period === option }} onPress={() => setPeriod(option)} style={[styles.rangeButton, period === option && styles.rangeButtonActive]}>
          <Text style={[styles.rangeButtonText, period === option && styles.rangeButtonTextActive]}>{option}</Text>
        </TouchableOpacity>)}
      </View>

      {activeSection !== 'body' && <ProgressAchievementCard section={activeSection} period={period}
        count={activeSection === 'nutrition' ? currentStats?.daysTracked ?? null : trainingLoading ? null : trainingProgress.completed}
        totalDays={currentStats?.totalDays} loading={activeSection === 'training' ? trainingLoading : reportLoading} trainingSessions={trainingProgress.sessionCounts} />}

      {/* The selectors, achievement, summary and details share one scroll area. */}
      <View style={styles.overallSummaryHeader}>
        {activeSection === 'nutrition' ? <NutritionProgressSummary stats={currentStats} period={period} loading={reportLoading} />
          : activeSection === 'training' ? <WorkoutActivitySummary history={workoutHistory} range={period}
            progress={trainingProgress.progress} calories={trainingProgress.calories}
            loading={trainingLoading} additionalCompletedWorkouts={trainingProgress.videoCount} additionalTimedSeconds={trainingProgress.meditationSeconds} />
            : <BodyProgressSummary history={bodyHistory} profile={profile} range={period}
              progress={bodyProgress.progress} loading={reportLoading} />}
      </View>

      {activeSection === 'nutrition' && (reportLoading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel="Loading saved nutrition" /><Text style={styles.ratingEyebrow}>Loading saved nutrition…</Text></View>
      ) : (
        <View style={styles.scroll}>

          {currentStats && <MacroAverageRings stats={currentStats} targets={getFallbackTargets(profile)} period={period} />}

          <TouchableOpacity accessibilityRole="button" accessibilityLabel="AI nutrition assessment"
            accessibilityHint="Opens an assessment for the selected nutrition report."
            accessibilityState={{ disabled: !canRequestAssessment, busy: currentAssessment?.status === 'loading' }}
            disabled={!canRequestAssessment} onPress={() => openAssessment()}
            style={[styles.assessmentButton, !canRequestAssessment && styles.assessmentDisabled]} activeOpacity={0.8}>
            <View style={styles.summaryIcon}><Ionicons name="sparkles" size={20} color="#FFFFFF" accessible={false} /></View>
            <View style={styles.assessmentButtonCopy}>
              <Text style={[styles.summaryHeadline, { fontSize: 16 }]}>AI nutrition assessment</Text>
              <Text style={styles.assessmentHint}>{aiSummary ? 'Saved for this report.' : currentAssessment?.status === 'loading'
                ? 'Your assessment is being prepared.' : 'Prepared only when you ask.'}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={themeColor('#FFFFFF')} accessible={false} />
          </TouchableOpacity>
          {!currentStats?.daysTracked && <Text style={styles.assessmentUnavailable}>Track a meal in this range to request an assessment.</Text>}

          {/* Macro Comparison Table */}
          {currentStats && previousStats && period !== 'All' && (
            <View style={styles.comparisonCard}>
              <View style={styles.compHeader}>
                <Text style={styles.compHeaderLabel}>Metric</Text>
                <Text style={styles.compHeaderCurrent}>Current</Text>
                <Text style={styles.compHeaderPrev}>Previous</Text>
                <Text style={styles.compHeaderTrend}>Trend</Text>
              </View>
              {[
                { label: '🔥 Avg Calories', current: currentStats.avgCalories, prev: previousStats.avgCalories, unit: '', lowerBetter: profile?.goal === 'fat_loss' },
                { label: '💪 Avg Protein', current: currentStats.avgProteinG, prev: previousStats.avgProteinG, unit: 'g', lowerBetter: false },
                { label: '🌾 Avg Carbs', current: currentStats.avgCarbsG, prev: previousStats.avgCarbsG, unit: 'g', lowerBetter: false },
                { label: '🥑 Avg Fat', current: currentStats.avgFatG, prev: previousStats.avgFatG, unit: 'g', lowerBetter: true },
              ].map((row, i) => {
                const t = trend(row.current, row.prev, row.lowerBetter);
                return (
                  <View key={i} style={styles.compRow}>
                    <Text style={styles.compLabel}>{row.label}</Text>
                    <Text style={styles.compCurrent}>{row.current}{row.unit}</Text>
                    <Text style={styles.compPrev}>{row.prev}{row.unit}</Text>
                    <Text style={[styles.compTrend, { color: themeColor(t.color) }]}>{t.arrow}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {currentStats && (
            <View style={styles.dailyCard}>
              <Text style={styles.cardTitle}>Daily Macro Scorecard</Text>
              <View style={styles.dailyHeader}>
                <Text style={styles.dailyDate}>Day</Text>
                <Text style={styles.dailyDiff}>Cal</Text>
                <Text style={styles.dailyDiff}>P</Text>
                <Text style={styles.dailyDiff}>C</Text>
                <Text style={styles.dailyDiff}>F</Text>
                <Text style={styles.dailyRating}>Score</Text>
              </View>
              {currentStats.dailyReports.slice(-10).reverse().map((day) => (
                <View key={day.date} style={styles.dailyRow}>
                  <Text style={styles.dailyDate}>{day.date.slice(5)}</Text>
                  <Text style={styles.dailyDiff}>{day.tracked ? formatDiff(day.diff.calories) : '-'}</Text>
                  <Text style={[styles.dailyDiff, day.tracked && { color: themeColor(day.diff.proteinG >= 0 ? GREEN : RED) }]}>
                    {day.tracked ? formatDiff(day.diff.proteinG, 'g') : '-'}
                  </Text>
                  <Text style={styles.dailyDiff}>{day.tracked ? formatDiff(day.diff.carbsG, 'g') : '-'}</Text>
                  <Text style={styles.dailyDiff}>{day.tracked ? formatDiff(day.diff.fatG, 'g') : '-'}</Text>
                  <Text style={[
                    styles.dailyRating,
                    { color: themeColor(day.rating >= 80 ? GREEN : day.rating >= 60 ? ORANGE : RED) },
                  ]}>
                    {day.rating}
                  </Text>
                </View>
              ))}
            </View>
          )}

          <View style={styles.shareRow}>
            <TouchableOpacity
              style={[styles.shareBtn, sharingReport && styles.shareBtnDisabled]}
              onPress={shareProgressReport}
              disabled={sharingReport}
              activeOpacity={0.82}
            >
              <Text style={styles.shareBtnText}>{sharingReport ? 'Creating Image...' : 'Share Report'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
      {activeSection === 'training' && (trainingLoading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel="Loading saved training" /><Text style={styles.ratingEyebrow}>Loading saved training…</Text></View>
      ) : (
        <View style={styles.scroll}>
          <WorkoutProgressCharts history={workoutHistory} range={period} showSummary={false} />
        </View>
      ))}
      {activeSection === 'body' && (reportLoading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel="Loading saved measurements" /><Text style={styles.ratingEyebrow}>Loading saved measurements…</Text></View>
      ) : (
        <View style={styles.scroll}>
          <View style={styles.fitnessBodySection}>
            <Text style={styles.cardTitle}>Body Measurements</Text>
            <Text style={styles.bodyIntro}>Add or update your measurements, then review your trends below.</Text>
            <BodyMeasurementsPanel key={owner ?? 'signed-out'} profile={profile} history={bodyHistory}
              onSaved={entry => {
                if (owner && photoOwner.current === owner && photoScreenActive.current) setBodyHistory(current => [entry, ...current]);
              }} onPhotosSaved={receiveProgressPhotos} />
          </View>
          <View style={styles.fitnessBodySection}>
            <BodyProgressPhotosCard photos={photos} addingPhoto={addingPhoto} onAdd={chooseProgressPhoto} />
          </View>
          <View style={styles.fitnessBodySection}>
            <BodyMeasurementTrendCharts history={bodyHistory} period={period} />
          </View>
        </View>
      ))}
      </ScrollView>
      <Modal visible={assessmentOpen && canRequestAssessment} transparent animationType="fade" onRequestClose={closeAssessment}>
        <View style={[styles.assessmentBackdrop, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
          <View accessibilityViewIsModal onAccessibilityEscape={closeAssessment} style={styles.assessmentDialog}>
            <View style={styles.summaryHeader}>
              <Text accessibilityRole="header" style={[styles.summaryHeadline, { flex: 1 }]}>AI nutrition assessment</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close nutrition assessment" onPress={closeAssessment} style={styles.assessmentClose}>
                <Ionicons name="close" size={24} color={themeColor('#FFFFFF')} accessible={false} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.assessmentScroll} contentContainerStyle={styles.assessmentBody} keyboardShouldPersistTaps="handled">
              {currentAssessment?.status === 'loading' ? <View accessibilityLiveRegion="polite" style={styles.assessmentLoading}>
                <ProcessingRing label="Preparing your nutrition assessment…" expectedMs={6000} />
              </View> : currentAssessment?.status === 'ready' ? <>
                <Text style={styles.summaryHeadline}>{summaryHeadline}</Text>
                {!!summaryDetails && <Text style={styles.summaryText}>{summaryDetails}</Text>}
              </> : currentAssessment?.status === 'error' ? <>
                <Text accessibilityRole="alert" style={styles.summaryText}>{currentAssessment.message}</Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry nutrition assessment" style={styles.assessmentRetry} onPress={() => openAssessment(true)}>
                  <Text style={styles.assessmentRetryText}>Retry assessment</Text>
                </TouchableOpacity>
              </> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
      {!reportLoading && currentStats && previousStats ? (
        <View style={styles.hiddenShareSlide} pointerEvents="none">
          <ViewShot ref={shareSlideRef} options={{ format: 'png', quality: 1 }}>
            <ProgressReportShareSlide
              period={period}
              currentStats={currentStats}
              previousStats={previousStats}
              profile={profile}
              bodyHistory={bodyHistory}
              photos={photos}
              aiSummary={aiSummary}
            />
          </ViewShot>
        </View>
      ) : null}
    </PremiumScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  reportScroller: { flex: 1 },
  reportContent: { flexGrow: 1 },
  center: { minHeight: 180, paddingVertical: 24, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(248,241,232,0.12)',
  },
  progressTabs: { flexDirection: 'row', marginHorizontal: 20, marginTop: 10, padding: 4, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.07)', gap: 4 },
  progressTab: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  rangeSelector: { flexDirection: 'row', marginHorizontal: 20, marginTop: 10, marginBottom: 2, padding: 4, borderRadius: 6, backgroundColor: '#17212D', gap: 4 },
  overallSummaryHeader: { paddingHorizontal: 20, paddingTop: 10, flexShrink: 0 },
  rangeButton: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  rangeButtonActive: { backgroundColor: '#FFD500' },
  rangeButtonText: { color: '#FFD500', fontSize: 13, fontWeight: '800' },
  rangeButtonTextActive: { color: '#151A22' },
  progressTabActive: { backgroundColor: ORANGE },
  progressTabText: { fontFamily: Typography.fontFamily, fontSize: Typography.cardTitle, color: 'rgba(255,255,255,0.62)', fontWeight: '700' },
  progressTabTextActive: { color: '#FFFFFF' },
  bodyIntro: { fontFamily: Typography.fontFamily, fontSize: 14, color: 'rgba(255,255,255,0.68)', lineHeight: 21, marginBottom: 14 },
  backBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(13,11,9,0.54)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.32)',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  back: { fontFamily: Typography.fontFamily, fontSize: 28, lineHeight: 30, color: '#FFFFFF', fontWeight: '700' },
  headerTitle: { fontSize: Typography.cardTitle, fontWeight: '700', color: '#FFFFFF', fontFamily: Typography.fontFamily },

  // Period toggle
  toggleRow: { flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 10, gap: 8 },
  toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: 6, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  toggleBtnActive: { backgroundColor: ORANGE },
  toggleText: { fontFamily: Typography.fontFamily, fontSize: Typography.label, fontWeight: '700', color: 'rgba(255,255,255,0.50)' },
  toggleTextActive: { color: '#FFFFFF' },
  hiddenShareSlide: { position: 'absolute', left: -9999, top: 0 },
  shareRow: {
    paddingTop: 6,
    paddingBottom: 4,
  },
  shareBtn: {
    height: 46,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(143,58,31,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(248,241,232,0.18)',
  },
  shareBtnDisabled: {
    opacity: 0.62,
  },
  shareBtnText: { fontFamily: Typography.fontFamily,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },

  scroll: { paddingHorizontal: 20, paddingTop: 12 },

  // On-demand AI assessment
  assessmentButton: { backgroundColor: '#1D1814', borderRadius: 6, borderWidth: 1, borderColor: ORANGE,
    padding: 14, gap: 12, minHeight: 68, marginBottom: 14, flexDirection: 'row', alignItems: 'center' },
  assessmentButtonCopy: { flex: 1, gap: 3 },
  assessmentHint: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.68)' },
  assessmentDisabled: { opacity: 0.5 },
  assessmentUnavailable: { fontFamily: Typography.fontFamily, fontSize: 12, lineHeight: 18, color: 'rgba(255,255,255,0.68)', marginTop: -6, marginBottom: 14 },
  assessmentBackdrop: { flex: 1, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.68)' },
  assessmentDialog: { width: '100%', maxHeight: '85%', backgroundColor: '#1D1814', borderRadius: 6, borderWidth: 1, borderColor: ORANGE, padding: 18, gap: 12 },
  assessmentClose: { width: 44, minHeight: 44, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: SURFACE },
  assessmentScroll: { flexGrow: 0, flexShrink: 1 },
  assessmentBody: { gap: 12, paddingBottom: 4 },
  assessmentLoading: { minHeight: 150, alignItems: 'center', justifyContent: 'center' },
  assessmentRetry: { minHeight: 46, borderRadius: 6, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  assessmentRetryText: { fontFamily: Typography.fontFamily, fontSize: 15, lineHeight: 21, fontWeight: '700', color: '#FFFFFF' },
  summaryHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryIcon: { width: 36, height: 36, borderRadius: 6, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center' },
  summaryHeadline: { fontFamily: Typography.fontFamily, fontSize: 18, lineHeight: 25, fontWeight: '800', color: '#FFFFFF' },
  summaryText: { fontFamily: Typography.fontFamily, fontSize: 15, color: 'rgba(255,255,255,0.85)', lineHeight: 24 },
  macroAverageCard: { backgroundColor: '#17212D', borderRadius: 6, borderWidth: 1, borderColor: '#313B47', padding: 12, marginBottom: 14, gap: 10 },
  macroAverageGrid: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  macroAverageItem: { flex: 1, minWidth: 0, alignItems: 'center', gap: 3, paddingVertical: 7, paddingHorizontal: 2, borderRadius: 6, backgroundColor: '#222D3B' },
  macroAverageValue: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums', 'lining-nums'], marginTop: 2 },
  macroAverageUnit: { color: 'rgba(255,255,255,0.68)', fontSize: 9, fontWeight: '600' },
  macroAverageLabel: { color: 'rgba(255,255,255,0.88)', fontSize: 10, lineHeight: 13, fontWeight: '700', marginTop: 1 },
  macroAverageTarget: { color: 'rgba(255,255,255,0.56)', fontSize: 8, lineHeight: 11, marginTop: 1 },
  fitnessBodySection: { marginTop: 24, gap: 8 },
  bodyTrendCard: { backgroundColor: '#17212D', borderRadius: 6, borderWidth: 1, borderColor: '#313B47', padding: 14, gap: 7 },
  bodyTrendTitle: { fontFamily: Typography.fontFamily, color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  bodyTrendValue: { fontFamily: Typography.fontFamily, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bodyTrendDate: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.58)', fontSize: 10, fontWeight: '600' },
  bodyTrendEmpty: { fontFamily: Typography.fontFamily, color: 'rgba(255,255,255,0.58)', fontSize: 13, paddingVertical: 20, textAlign: 'center' },

  // Comparison table
  comparisonCard: { backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1, borderColor: BORDER, marginBottom: 14, overflow: 'hidden' },
  compHeader: { flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 14, backgroundColor: 'rgba(255,255,255,0.04)' },
  compHeaderLabel: { fontFamily: Typography.fontFamily, flex: 2, fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.35)', letterSpacing: 0.5 },
  compHeaderCurrent: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 11, fontWeight: '700', color: ORANGE, textAlign: 'center', letterSpacing: 0.5 },
  compHeaderPrev: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.35)', textAlign: 'center', letterSpacing: 0.5 },
  compHeaderTrend: { fontFamily: Typography.fontFamily, width: 30, fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.35)', textAlign: 'center' },
  compRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.04)' },
  compLabel: { fontFamily: Typography.fontFamily, flex: 2, fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.70)' },
  compCurrent: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 15, fontWeight: '700', color: '#FFFFFF', textAlign: 'center' },
  compPrev: { fontFamily: Typography.fontFamily, flex: 1, fontSize: Typography.label, fontWeight: '600', color: 'rgba(255,255,255,0.40)', textAlign: 'center' },
  compTrend: { fontFamily: Typography.fontFamily, width: 30, fontSize: Typography.cardTitle, fontWeight: '700', textAlign: 'center' },

  // Compact nutrition overview
  nutritionOverviewCard: { flexDirection: 'column', alignItems: 'stretch', padding: 12, gap: 10 },
  nutritionOverviewHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nutritionOverviewMetrics: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  nutritionOverviewItem: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 4 },
  nutritionOverviewValue: { fontFamily: Typography.fontFamily, fontSize: 18, fontWeight: '800', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  nutritionOverviewLabel: { fontFamily: Typography.fontFamily, fontSize: 10, lineHeight: 14, color: 'rgba(248,241,232,0.70)', textAlign: 'center' },
  nutritionOverviewGaugeCenter: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  nutritionOverviewScore: { fontFamily: Typography.fontFamily, fontSize: 20, fontWeight: '800', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  nutritionOverviewMaximum: { fontFamily: Typography.fontFamily, fontSize: 9, fontWeight: '600', color: 'rgba(248,241,232,0.65)' },

  // Weighted rating
  ratingCard: {
    backgroundColor: 'rgba(143,58,31,0.12)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.26)',
    padding: 16,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  ratingEyebrow: { flex: 1, fontFamily: Typography.fontFamily, fontSize: 13, fontWeight: '800', color: 'rgba(248,241,232,0.80)', textTransform: 'uppercase' },
  overallProgressDetail: { fontFamily: Typography.fontFamily, fontSize: 11, color: 'rgba(248,241,232,0.62)', lineHeight: 16 },

  // Daily scorecard
  dailyCard: { backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  dailyHeader: {
    flexDirection: 'row',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  dailyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 34,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  dailyDate: { fontFamily: Typography.fontFamily, flex: 1.05, fontSize: Typography.caption, fontWeight: '700', color: 'rgba(248,241,232,0.70)' },
  dailyDiff: { fontFamily: Typography.fontFamily, flex: 0.9, fontSize: 11, fontWeight: '700', color: 'rgba(248,241,232,0.58)', textAlign: 'center' },
  dailyRating: { fontFamily: Typography.fontFamily, flex: 0.9, fontSize: Typography.caption, fontWeight: '700', color: '#FFFFFF', textAlign: 'right' },
  dailyMore: { fontFamily: Typography.fontFamily, marginTop: 10, fontSize: 11, lineHeight: 16, fontWeight: '700', color: 'rgba(248,241,232,0.45)' },

  // Body stats
  bodyCard: { backgroundColor: SURFACE, borderRadius: 6, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  cardTitle: { fontFamily: Typography.fontFamily, fontSize: 15, fontWeight: '700', color: '#FFFFFF', marginBottom: 12 },
  bodyCompRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  bodyCompLabel: { fontFamily: Typography.fontFamily, flex: 2, fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.70)' },
  bodyCompCurrent: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 15, fontWeight: '700', color: '#FFFFFF', textAlign: 'center' },
  bodyCompPrev: { fontFamily: Typography.fontFamily, flex: 1, fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.40)', textAlign: 'center' },
  bodyCompTrend: { fontFamily: Typography.fontFamily, width: 30, fontSize: Typography.cardTitle, fontWeight: '700', textAlign: 'center' },

});

const baseSlideStyles = StyleSheet.create({
  cardOuter: {
    width: 1400,
    height: 900,
    overflow: 'hidden',
    backgroundColor: '#120B08',
  },
  bg: { flex: 1, backgroundColor: '#0D0B09' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(22,10,5,0.70)',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingTop: 34,
    paddingHorizontal: 38,
  },
  titleBanner: {
    maxWidth: 920,
    paddingVertical: 18,
    paddingHorizontal: 30,
    backgroundColor: '#7B1A1A',
    borderRadius: 6,
    borderWidth: 2,
    borderColor: 'rgba(255,248,240,0.16)',
  },
  brand: {
    color: ORANGE,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  title: {
    color: '#FFF8F0',
    fontSize: Typography.pageTitle,
    fontWeight: '700',
    fontFamily: Typography.fontFamily,
    fontStyle: 'italic',
    marginTop: 2,
  },
  ratingBadge: {
    width: 190,
    height: 150,
    borderRadius: 6,
    backgroundColor: 'rgba(245,230,200,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 5,
    borderColor: '#FFFFFF',
    transform: [{ rotate: '3deg' }],
  },
  ratingValue: { fontFamily: Typography.fontFamily,
    color: '#3D1A0A',
    fontSize: 62,
    fontWeight: '700',
    lineHeight: 70,
  },
  ratingLabel: { fontFamily: Typography.fontFamily,
    color: ORANGE,
    fontSize: Typography.body,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  heroRow: {
    flexDirection: 'row',
    gap: 22,
    paddingHorizontal: 38,
    paddingTop: 22,
  },
  coachPanel: {
    flex: 1,
    minHeight: 188,
    backgroundColor: 'rgba(245,230,200,0.92)',
    borderRadius: 6,
    padding: 24,
  },
  panelEyebrow: { fontFamily: Typography.fontFamily,
    color: ORANGE,
    fontSize: Typography.cardTitle,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  coachText: { fontFamily: Typography.fontFamily,
    color: '#3D1A0A',
    fontSize: 30,
    fontWeight: '700',
    lineHeight: 38,
    marginTop: 8,
  },
  motivationText: { fontFamily: Typography.fontFamily,
    color: '#7B1A1A',
    fontSize: Typography.sectionTitle,
    fontWeight: '700',
    marginTop: 12,
  },
  photoPanel: {
    width: 270,
    height: 188,
    borderRadius: 6,
    borderWidth: 6,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    backgroundColor: 'rgba(245,230,200,0.92)',
  },
  progressPhoto: {
    width: '100%',
    height: '100%',
  },
  photoDate: { fontFamily: Typography.fontFamily,
    position: 'absolute',
    left: 12,
    bottom: 10,
    color: '#FFFFFF',
    fontSize: Typography.body,
    fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.52)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  photoPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
  },
  photoPlaceholderText: { fontFamily: Typography.fontFamily,
    color: '#3D1A0A',
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 28,
  },
  metricRow: {
    flexDirection: 'row',
    gap: 16,
    paddingHorizontal: 38,
    paddingTop: 20,
  },
  metricCard: {
    flex: 1,
    height: 116,
    backgroundColor: 'rgba(15,15,15,0.82)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(245,230,200,0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricValue: { fontFamily: Typography.fontFamily,
    color: '#FFF8F0',
    fontSize: 42,
    fontWeight: '700',
    lineHeight: 48,
  },
  metricLabel: { fontFamily: Typography.fontFamily,
    color: 'rgba(255,248,240,0.62)',
    fontSize: Typography.body,
    fontWeight: '600',
    marginTop: 6,
    textTransform: 'uppercase',
  },
  columnsRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 20,
    paddingHorizontal: 38,
    paddingTop: 20,
  },
  column: {
    flex: 1,
    backgroundColor: 'rgba(245,230,200,0.92)',
    borderRadius: 6,
    overflow: 'hidden',
  },
  sectionHeader: {
    backgroundColor: '#7B1A1A',
    paddingVertical: 12,
    paddingHorizontal: 18,
  },
  sectionHeaderText: {
    color: '#FFF8F0',
    fontSize: 28,
    fontWeight: '700',
    fontFamily: Typography.fontFamily,
    fontStyle: 'italic',
  },
  sectionBody: {
    flex: 1,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  macroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(61,26,10,0.12)',
  },
  macroLabel: { fontFamily: Typography.fontFamily,
    flex: 1.2,
    color: '#3D1A0A',
    fontSize: Typography.body,
    fontWeight: '600',
  },
  macroCurrent: { fontFamily: Typography.fontFamily,
    flex: 0.8,
    color: '#1A1A1A',
    fontSize: Typography.pageTitle,
    fontWeight: '700',
    textAlign: 'right',
  },
  macroPrevious: { fontFamily: Typography.fontFamily,
    flex: 0.95,
    color: 'rgba(61,26,10,0.58)',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'right',
  },
  macroDiff: { fontFamily: Typography.fontFamily,
    flex: 0.7,
    fontSize: 21,
    fontWeight: '700',
    textAlign: 'right',
  },
  bodySummary: {
    marginTop: 18,
    padding: 16,
    borderRadius: 6,
    backgroundColor: 'rgba(143,58,31,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(143,58,31,0.20)',
  },
  bodySummaryText: { fontFamily: Typography.fontFamily,
    color: '#3D1A0A',
    fontSize: 26,
    fontWeight: '700',
  },
  bodySummarySub: { fontFamily: Typography.fontFamily,
    color: 'rgba(61,26,10,0.66)',
    fontSize: 17,
    fontWeight: '700',
    marginTop: 4,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 42,
    gap: 12,
  },
  scoreDate: { fontFamily: Typography.fontFamily,
    width: 72,
    color: '#3D1A0A',
    fontSize: Typography.cardTitle,
    fontWeight: '700',
  },
  scoreTrack: {
    flex: 1,
    height: 18,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: 'rgba(61,26,10,0.16)',
  },
  scoreFill: {
    height: '100%',
    borderRadius: 6,
    backgroundColor: ORANGE,
  },
  scoreValue: { fontFamily: Typography.fontFamily,
    width: 48,
    color: '#3D1A0A',
    fontSize: Typography.sectionTitle,
    fontWeight: '700',
    textAlign: 'right',
  },
  emptyScore: { fontFamily: Typography.fontFamily,
    color: '#3D1A0A',
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 30,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 38,
    paddingVertical: 16,
  },
  footerTag: { fontFamily: Typography.fontFamily,
    color: '#FFF8F0',
    fontSize: 22,
    fontWeight: '700',
  },
  footerUrl: { fontFamily: Typography.fontFamily,
    color: ORANGE,
    fontSize: Typography.pageTitle,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});

// Share the original palette with themed component styles.
const baseStyles = styles;
