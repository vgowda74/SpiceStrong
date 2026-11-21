export type EquipmentOption = {
  id: string;
  label: string;
  icon: string;
  supported: boolean;
};

export type EquipmentGroup = {
  title: string;
  items: readonly EquipmentOption[];
};

// Supported choices map to the exercise catalog's canonical equipment names.
// The remaining Home and Gym items are visible but disabled until reviewed
// exercise variations are available for them.
export const HOME_EQUIPMENT_GROUPS: readonly EquipmentGroup[] = [
  { title: 'FREE WEIGHTS', items: [
    { id: 'Barbell', label: 'Barbell', icon: 'weight', supported: true },
    { id: 'Dumbbells', label: 'Dumbbells', icon: 'dumbbell', supported: true },
    { id: 'Kettlebell', label: 'Kettlebells', icon: 'weight-lifter', supported: true },
  ] },
  { title: 'BAR AND BENCH', items: [
    { id: 'Bench', label: 'Bench', icon: 'seat', supported: true },
    { id: 'Adjustable bench', label: 'Adjustable Bench', icon: 'seat-recline-extra', supported: true },
    { id: 'Chair', label: 'Chair', icon: 'chair-rolling', supported: true },
    { id: 'crunch-bench', label: 'Crunch Bench', icon: 'seat', supported: false },
    { id: 'pull-up-bar', label: 'Pull-Up Bar', icon: 'arm-flex', supported: false },
  ] },
  { title: 'BANDS', items: [
    { id: 'loop-band', label: 'Loop Band', icon: 'infinity', supported: false },
    { id: 'Resistance band', label: 'Power Band', icon: 'link-variant', supported: true },
  ] },
  { title: 'BODYWEIGHT', items: [
    { id: 'Bodyweight', label: 'Bodyweight', icon: 'human', supported: true },
  ] },
  { title: 'OTHER', items: [
    { id: 'jump-rope', label: 'Jump Rope', icon: 'jump-rope', supported: false },
    { id: 'plyo-box', label: 'Plyo Box', icon: 'cube-outline', supported: false },
    { id: 'roller', label: 'Roller', icon: 'roller-skate', supported: false },
    { id: 'stability-ball', label: 'Stability Ball', icon: 'circle-outline', supported: false },
    { id: 'wheel-rollout', label: 'Wheel Rollout', icon: 'circle-slice-8', supported: false },
    { id: 'Exercise mat', label: 'Yoga Mat', icon: 'yoga', supported: true },
  ] },
];

export const GYM_EQUIPMENT_GROUPS: readonly EquipmentGroup[] = [
  { title: 'FREE WEIGHTS', items: [
    { id: 'gym-olympic-barbell', label: 'Olympic Barbell', icon: 'weight', supported: false },
    { id: 'gym-ez-bar', label: 'EZ Curl Bar', icon: 'weight', supported: false },
    { id: 'gym-trap-bar', label: 'Trap Bar', icon: 'weight', supported: false },
    { id: 'gym-fixed-dumbbells', label: 'Fixed Dumbbells', icon: 'dumbbell', supported: false },
    { id: 'gym-adjustable-dumbbells', label: 'Adjustable Dumbbells', icon: 'dumbbell', supported: false },
    { id: 'gym-kettlebells', label: 'Kettlebells', icon: 'weight-lifter', supported: false },
    { id: 'gym-weight-plates', label: 'Weight Plates', icon: 'circle-slice-8', supported: false },
  ] },
  { title: 'RACKS AND BENCHES', items: [
    { id: 'gym-power-rack', label: 'Power Rack', icon: 'view-grid-outline', supported: false },
    { id: 'gym-squat-rack', label: 'Squat Rack', icon: 'view-grid-outline', supported: false },
    { id: 'gym-smith-machine', label: 'Smith Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-flat-bench', label: 'Flat Bench', icon: 'seat', supported: false },
    { id: 'gym-adjustable-bench', label: 'Adjustable Bench', icon: 'seat-recline-extra', supported: false },
    { id: 'gym-olympic-bench', label: 'Olympic Bench', icon: 'seat', supported: false },
    { id: 'gym-decline-bench', label: 'Decline Bench', icon: 'seat-recline-extra', supported: false },
  ] },
  { title: 'CABLE MACHINES', items: [
    { id: 'gym-cable-crossover', label: 'Cable Crossover', icon: 'source-branch', supported: false },
    { id: 'gym-functional-trainer', label: 'Functional Trainer', icon: 'source-branch', supported: false },
    { id: 'gym-lat-pulldown', label: 'Lat Pulldown Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-seated-row', label: 'Seated Row Machine', icon: 'rowing', supported: false },
    { id: 'gym-cable-tower', label: 'Cable Tower', icon: 'view-grid-outline', supported: false },
    { id: 'gym-cable-handles', label: 'Cable Handles', icon: 'link-variant', supported: false },
  ] },
  { title: 'CHEST MACHINES', items: [
    { id: 'gym-chest-press', label: 'Chest Press Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-pec-deck', label: 'Pec Deck', icon: 'arm-flex', supported: false },
    { id: 'gym-incline-press', label: 'Incline Press Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-assisted-dip', label: 'Assisted Dip Machine', icon: 'weight-lifter', supported: false },
  ] },
  { title: 'BACK AND SHOULDER MACHINES', items: [
    { id: 'gym-assisted-pullup', label: 'Assisted Pull-Up Machine', icon: 'arm-flex', supported: false },
    { id: 'gym-shoulder-press', label: 'Shoulder Press Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-lateral-raise', label: 'Lateral Raise Machine', icon: 'arm-flex', supported: false },
    { id: 'gym-rear-delt', label: 'Rear Delt Machine', icon: 'arm-flex', supported: false },
    { id: 'gym-pullover', label: 'Pullover Machine', icon: 'weight-lifter', supported: false },
  ] },
  { title: 'LEG MACHINES', items: [
    { id: 'gym-leg-press', label: 'Leg Press', icon: 'weight-lifter', supported: false },
    { id: 'gym-hack-squat', label: 'Hack Squat Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-leg-extension', label: 'Leg Extension Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-leg-curl', label: 'Leg Curl Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-hip-abductor', label: 'Hip Abductor Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-hip-adductor', label: 'Hip Adductor Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-calf-raise', label: 'Calf Raise Machine', icon: 'weight-lifter', supported: false },
    { id: 'gym-glute-drive', label: 'Glute Drive Machine', icon: 'weight-lifter', supported: false },
  ] },
  { title: 'CARDIO MACHINES', items: [
    { id: 'gym-treadmill', label: 'Treadmill', icon: 'run', supported: false },
    { id: 'gym-elliptical', label: 'Elliptical', icon: 'run', supported: false },
    { id: 'gym-stationary-bike', label: 'Stationary Bike', icon: 'bike', supported: false },
    { id: 'gym-rowing-machine', label: 'Rowing Machine', icon: 'rowing', supported: false },
    { id: 'gym-stair-climber', label: 'Stair Climber', icon: 'stairs', supported: false },
  ] },
  { title: 'BANDS AND ACCESSORIES', items: [
    { id: 'gym-resistance-bands', label: 'Resistance Bands', icon: 'link-variant', supported: false },
    { id: 'gym-mini-bands', label: 'Mini Bands', icon: 'infinity', supported: false },
    { id: 'gym-suspension-trainer', label: 'Suspension Trainer', icon: 'link-variant', supported: false },
    { id: 'gym-gymnastic-rings', label: 'Gymnastic Rings', icon: 'ring', supported: false },
    { id: 'gym-ab-wheel', label: 'Ab Wheel', icon: 'circle-slice-8', supported: false },
    { id: 'gym-medicine-ball', label: 'Medicine Ball', icon: 'basketball', supported: false },
    { id: 'gym-stability-ball', label: 'Stability Ball', icon: 'circle-outline', supported: false },
  ] },
];

export const HOME_EQUIPMENT_OPTIONS = HOME_EQUIPMENT_GROUPS.flatMap(group => group.items);
export const GYM_EQUIPMENT_OPTIONS = GYM_EQUIPMENT_GROUPS.flatMap(group => group.items);
export const HOME_EQUIPMENT_COUNT = HOME_EQUIPMENT_OPTIONS.length;
export const GYM_EQUIPMENT_COUNT = GYM_EQUIPMENT_OPTIONS.length;
