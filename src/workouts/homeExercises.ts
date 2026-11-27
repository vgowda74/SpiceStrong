import type { MovementTag } from './preferences';

export interface HomeExercise {
  id: string; name: string; muscle: string; equipment: string; description: string;
  tags: readonly MovementTag[]; requiredEquipment?: readonly string[]; timed?: boolean;
  manualSelectionOnly?: boolean;
  sourceUrl?: string;
}

/** Compatibility-only identities for saved workouts. Never expose as new built-in choices. */
export const LEGACY_HOME_EXERCISES: readonly HomeExercise[] = [
  {
    "id": "kettlebell-goblet-squat",
    "name": "Kettlebell goblet squat",
    "muscle": "Quads",
    "equipment": "Kettlebell",
    "tags": [
      "knee_bend",
      "wrist_load"
    ],
    "description": "Hold the bell at your chest, bend your hips and knees, then stand tall."
  },
  {
    "id": "dumbbell-front-squat",
    "name": "Dumbbell front squat",
    "muscle": "Quads",
    "equipment": "Dumbbells",
    "tags": [
      "knee_bend",
      "wrist_load"
    ],
    "description": "Hold weights at your shoulders, squat with your chest lifted, then stand."
  },
  {
    "id": "barbell-front-squat",
    "name": "Barbell front squat",
    "muscle": "Quads",
    "equipment": "Barbell",
    "tags": [
      "knee_bend",
      "wrist_load"
    ],
    "description": "Hold a manageable bar at your front shoulders and squat with your torso upright."
  },
  {
    "id": "reverse-lunge",
    "name": "Reverse lunge",
    "muscle": "Quads",
    "equipment": "Bodyweight",
    "tags": [
      "knee_bend",
      "balance"
    ],
    "description": "Step backward, lower both knees with control, then return to standing."
  },
  {
    "id": "dumbbell-split-squat",
    "name": "Dumbbell split squat",
    "muscle": "Quads",
    "equipment": "Dumbbells",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "Hold weights at your sides in a split stance, lower straight down, then rise."
  },
  {
    "id": "band-squat",
    "name": "Resistance-band squat",
    "muscle": "Quads",
    "equipment": "Resistance band",
    "tags": [
      "knee_bend",
      "wrist_load"
    ],
    "description": "Stand on the band holding its ends at your shoulders, then squat and stand."
  },
  {
    "id": "kettlebell-rdl",
    "name": "Kettlebell Romanian deadlift",
    "muscle": "Hamstrings",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Hold the bell in front, hinge your hips back with soft knees, then stand."
  },
  {
    "id": "barbell-rdl",
    "name": "Barbell Romanian deadlift",
    "muscle": "Hamstrings",
    "equipment": "Barbell",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Keep the bar near your legs as you hinge back, then extend your hips."
  },
  {
    "id": "band-rdl",
    "name": "Resistance-band Romanian deadlift",
    "muscle": "Hamstrings",
    "equipment": "Resistance band",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Stand on the band, hold its ends, hinge your hips back, then stand tall."
  },
  {
    "id": "heel-dig-bridge",
    "name": "Heel-dig bridge",
    "muscle": "Hamstrings",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie with knees bent, press your heels down and lift your hips with control."
  },
  {
    "id": "bodyweight-good-morning",
    "name": "Bodyweight good morning",
    "muscle": "Hamstrings",
    "equipment": "Bodyweight",
    "tags": [
      "hip_hinge"
    ],
    "description": "Keep knees soft, push your hips back with a flat back, then stand."
  },
  {
    "id": "dumbbell-glute-bridge",
    "name": "Dumbbell glute bridge",
    "muscle": "Glutes",
    "equipment": "Dumbbells",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie with knees bent, secure a dumbbell across your hips and lift your hips."
  },
  {
    "id": "band-glute-bridge",
    "name": "Banded glute bridge",
    "muscle": "Glutes",
    "equipment": "Resistance band",
    "tags": [
      "floor"
    ],
    "description": "Place a loop band above your knees, keep knees apart and raise your hips."
  },
  {
    "id": "quadruped-hip-extension",
    "name": "Quadruped hip extension",
    "muscle": "Glutes",
    "equipment": "Bodyweight",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "On hands and knees, lift one bent leg behind you without arching your back."
  },
  {
    "id": "standing-hip-extension",
    "name": "Standing hip extension",
    "muscle": "Glutes",
    "equipment": "Bodyweight",
    "tags": [
      "balance"
    ],
    "description": "Stand tall and move one leg backward without leaning your torso forward."
  },
  {
    "id": "kettlebell-sumo-deadlift",
    "name": "Kettlebell sumo deadlift",
    "muscle": "Glutes",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "knee_bend",
      "wrist_load"
    ],
    "description": "Take a wide stance, grip the bell between your feet and stand with control."
  },
  {
    "id": "dumbbell-calf-raise",
    "name": "Dumbbell calf raise",
    "muscle": "Calves",
    "equipment": "Dumbbells",
    "tags": [
      "balance",
      "wrist_load"
    ],
    "description": "Hold weights at your sides, rise onto your toes, then lower slowly."
  },
  {
    "id": "kettlebell-calf-raise",
    "name": "Kettlebell calf raise",
    "muscle": "Calves",
    "equipment": "Kettlebell",
    "tags": [
      "balance",
      "wrist_load"
    ],
    "description": "Hold the bell by your side, lift both heels, then lower with control."
  },
  {
    "id": "seated-calf-raise",
    "name": "Seated calf raise",
    "muscle": "Calves",
    "equipment": "Chair",
    "tags": [],
    "description": "Sit on a stable chair with feet flat, lift your heels, then lower slowly."
  },
  {
    "id": "seated-dumbbell-calf-raise",
    "name": "Seated dumbbell calf raise",
    "muscle": "Calves",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Sit on a stable chair, secure weights on your thighs and raise your heels.",
    "requiredEquipment": [
      "Chair"
    ]
  },
  {
    "id": "single-leg-calf-raise",
    "name": "Single-leg calf raise",
    "muscle": "Calves",
    "equipment": "Bodyweight",
    "tags": [
      "balance"
    ],
    "description": "Balance on one foot near stable support, lift your heel, then lower slowly."
  },
  {
    "id": "dumbbell-floor-press",
    "name": "Dumbbell floor press",
    "muscle": "Chest",
    "equipment": "Dumbbells",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie on the floor, lower your elbows gently to the floor and press up."
  },
  {
    "id": "kettlebell-floor-press",
    "name": "Kettlebell floor press",
    "muscle": "Chest",
    "equipment": "Kettlebell",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie on the floor with the bell safely racked and press it above your chest."
  },
  {
    "id": "wall-push-up",
    "name": "Wall push-up",
    "muscle": "Chest",
    "equipment": "Bodyweight",
    "tags": [
      "wrist_load"
    ],
    "description": "Place hands on a wall, bend your elbows toward it, then press away."
  },
  {
    "id": "knee-push-up",
    "name": "Knee push-up",
    "muscle": "Chest",
    "equipment": "Bodyweight",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Keep a straight line from knees to shoulders, lower your chest, then press up."
  },
  {
    "id": "dumbbell-squeeze-press",
    "name": "Dumbbell squeeze floor press",
    "muscle": "Chest",
    "equipment": "Dumbbells",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie on the floor, gently press weights together over your chest and press up."
  },
  {
    "id": "kettlebell-row",
    "name": "Kettlebell row",
    "muscle": "Back",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Hinge with a flat back, pull the bell toward your hip, then lower slowly."
  },
  {
    "id": "band-bent-over-row",
    "name": "Resistance-band bent-over row",
    "muscle": "Back",
    "equipment": "Resistance band",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Stand on the band, hinge forward and pull its ends toward your ribs."
  },
  {
    "id": "dumbbell-reverse-fly",
    "name": "Dumbbell reverse fly",
    "muscle": "Back",
    "equipment": "Dumbbells",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Hinge forward with soft elbows, raise weights out to the sides, then lower."
  },
  {
    "id": "prone-w-raise",
    "name": "Prone W raise",
    "muscle": "Back",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie face down, bend elbows into a W and gently lift your hands and elbows."
  },
  {
    "id": "band-pull-apart",
    "name": "Band pull-apart",
    "muscle": "Back",
    "equipment": "Resistance band",
    "tags": [
      "wrist_load"
    ],
    "description": "Hold the band at chest height and pull your hands apart without shrugging."
  },
  {
    "id": "kettlebell-shoulder-press",
    "name": "Kettlebell shoulder press",
    "muscle": "Shoulders",
    "equipment": "Kettlebell",
    "tags": [
      "overhead",
      "wrist_load"
    ],
    "description": "Start with the bell at your shoulder and press overhead without leaning back."
  },
  {
    "id": "band-overhead-press",
    "name": "Resistance-band overhead press",
    "muscle": "Shoulders",
    "equipment": "Resistance band",
    "tags": [
      "overhead",
      "wrist_load"
    ],
    "description": "Stand on the band, start hands at shoulders and press overhead with control."
  },
  {
    "id": "dumbbell-front-raise",
    "name": "Dumbbell front raise",
    "muscle": "Shoulders",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Raise the weights in front to shoulder height, then lower without swinging."
  },
  {
    "id": "band-lateral-raise",
    "name": "Resistance-band lateral raise",
    "muscle": "Shoulders",
    "equipment": "Resistance band",
    "tags": [
      "wrist_load"
    ],
    "description": "Stand on the band and raise your arms to the sides up to shoulder height."
  },
  {
    "id": "scaption-raise",
    "name": "Dumbbell scaption raise",
    "muscle": "Shoulders",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "With thumbs up, lift weights diagonally forward to shoulder height and lower."
  },
  {
    "id": "hammer-curl",
    "name": "Dumbbell hammer curl",
    "muscle": "Biceps",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Keep palms facing inward and elbows still as you curl the weights up."
  },
  {
    "id": "concentration-curl",
    "name": "Dumbbell concentration curl",
    "muscle": "Biceps",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Sit on a stable chair, brace an elbow against your inner thigh and curl.",
    "requiredEquipment": [
      "Chair"
    ]
  },
  {
    "id": "kettlebell-curl",
    "name": "Kettlebell curl",
    "muscle": "Biceps",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Grip the bell with both hands and curl it while keeping elbows by your sides."
  },
  {
    "id": "reverse-barbell-curl",
    "name": "Reverse barbell curl",
    "muscle": "Biceps",
    "equipment": "Barbell",
    "tags": [
      "wrist_load"
    ],
    "description": "Hold the bar palms down and curl with elbows close to your sides."
  },
  {
    "id": "seated-dumbbell-curl",
    "name": "Seated dumbbell curl",
    "muscle": "Biceps",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Sit upright on a stable chair and curl the weights without swinging.",
    "requiredEquipment": [
      "Chair"
    ]
  },
  {
    "id": "triceps-kickback",
    "name": "Dumbbell triceps kickback",
    "muscle": "Triceps",
    "equipment": "Dumbbells",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Hinge forward, hold upper arms still and straighten your elbows behind you."
  },
  {
    "id": "close-grip-push-up",
    "name": "Close-grip push-up",
    "muscle": "Triceps",
    "equipment": "Bodyweight",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Place hands closer than shoulder width and press up with elbows near your sides."
  },
  {
    "id": "lying-triceps-extension",
    "name": "Lying dumbbell triceps extension",
    "muscle": "Triceps",
    "equipment": "Dumbbells",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie on the floor, hold weights above your chest and bend then extend elbows."
  },
  {
    "id": "band-overhead-triceps-extension",
    "name": "Band overhead triceps extension",
    "muscle": "Triceps",
    "equipment": "Resistance band",
    "tags": [
      "overhead",
      "wrist_load"
    ],
    "description": "Secure the band under your foot, hold an end overhead and straighten your elbow."
  },
  {
    "id": "kettlebell-triceps-extension",
    "name": "Kettlebell triceps extension",
    "muscle": "Triceps",
    "equipment": "Kettlebell",
    "tags": [
      "overhead",
      "wrist_load"
    ],
    "description": "Hold the bell with both hands overhead, bend elbows, then extend with control."
  },
  {
    "id": "reverse-wrist-curl",
    "name": "Reverse dumbbell wrist curl",
    "muscle": "Forearms",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Rest forearms palms down and lift then lower your wrists with light weights."
  },
  {
    "id": "hammer-pronation",
    "name": "Dumbbell forearm rotation",
    "muscle": "Forearms",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Support your forearm and slowly rotate a light dumbbell palm up and palm down."
  },
  {
    "id": "barbell-wrist-curl",
    "name": "Barbell wrist curl",
    "muscle": "Forearms",
    "equipment": "Barbell",
    "tags": [
      "wrist_load"
    ],
    "description": "Support forearms palms up and curl the bar with only your wrists."
  },
  {
    "id": "farmer-hold",
    "name": "Dumbbell farmer hold",
    "muscle": "Forearms",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Stand tall holding weights at your sides with steady wrists and relaxed shoulders.",
    "timed": true
  },
  {
    "id": "kettlebell-suitcase-hold",
    "name": "Kettlebell suitcase hold",
    "muscle": "Forearms",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Stand upright with the bell at one side and resist leaning toward it.",
    "timed": true
  },
  {
    "id": "bird-dog",
    "name": "Bird dog",
    "muscle": "Lower back",
    "equipment": "Bodyweight",
    "tags": [
      "floor",
      "wrist_load",
      "balance"
    ],
    "description": "From hands and knees, extend opposite arm and leg while keeping your torso steady."
  },
  {
    "id": "prone-back-extension",
    "name": "Prone back extension",
    "muscle": "Lower back",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie face down and gently lift your chest a short distance without forcing an arch."
  },
  {
    "id": "prone-alternate-leg-lift",
    "name": "Prone alternating leg lift",
    "muscle": "Lower back",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie face down and lift one straight leg slightly while keeping your pelvis steady."
  },
  {
    "id": "standing-hip-hinge",
    "name": "Standing hip hinge",
    "muscle": "Lower back",
    "equipment": "Bodyweight",
    "tags": [
      "hip_hinge"
    ],
    "description": "With soft knees, push hips back while keeping your spine steady, then stand."
  },
  {
    "id": "quadruped-leg-reach",
    "name": "Quadruped leg reach",
    "muscle": "Lower back",
    "equipment": "Bodyweight",
    "tags": [
      "floor",
      "wrist_load",
      "balance"
    ],
    "description": "From hands and knees, slide one leg back and lift it without twisting your hips."
  },
  {
    "id": "forearm-knee-plank",
    "name": "Forearm knee plank",
    "muscle": "Core",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Rest on forearms and knees, brace your abdomen and keep your torso straight.",
    "timed": true
  },
  {
    "id": "bear-hold",
    "name": "Bear hold",
    "muscle": "Core",
    "equipment": "Bodyweight",
    "tags": [
      "floor",
      "wrist_load",
      "knee_bend"
    ],
    "description": "Start on hands and knees, brace your core and hover your knees just off the floor.",
    "timed": true
  },
  {
    "id": "kettlebell-suitcase-march",
    "name": "Kettlebell suitcase march",
    "muscle": "Core",
    "equipment": "Kettlebell",
    "tags": [
      "balance",
      "wrist_load"
    ],
    "description": "Hold the bell at one side and march slowly while keeping your torso upright."
  },
  {
    "id": "dumbbell-dead-bug",
    "name": "Dumbbell dead bug",
    "muscle": "Core",
    "equipment": "Dumbbells",
    "tags": [
      "floor",
      "overhead",
      "wrist_load"
    ],
    "description": "Hold light weights above your chest and alternate extending your legs with control."
  },
  {
    "id": "standing-cross-body-knee-raise",
    "name": "Standing cross-body knee raise",
    "muscle": "Core",
    "equipment": "Bodyweight",
    "tags": [
      "balance",
      "knee_bend"
    ],
    "description": "Stand tall and bring one knee toward the opposite elbow with a controlled turn."
  },
  {
    "id": "crunch",
    "name": "Crunch",
    "muscle": "Abdominals",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie with knees bent and lift your shoulders a little while keeping your neck relaxed."
  },
  {
    "id": "reverse-crunch",
    "name": "Reverse crunch",
    "muscle": "Abdominals",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie on your back and gently curl your pelvis up as knees move toward your chest."
  },
  {
    "id": "heel-tap",
    "name": "Supine heel tap",
    "muscle": "Abdominals",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie with knees raised and bent, brace your abdomen and lower one heel at a time."
  },
  {
    "id": "bent-knee-leg-lower",
    "name": "Bent-knee leg lower",
    "muscle": "Abdominals",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie on your back and lower bent legs only as far as you can keep your back steady."
  },
  {
    "id": "seated-knee-tuck",
    "name": "Seated knee tuck",
    "muscle": "Abdominals",
    "equipment": "Chair",
    "tags": [
      "knee_bend"
    ],
    "description": "Sit securely on a stable chair and bring knees toward your chest with control."
  },
  {
    "id": "knee-side-plank",
    "name": "Knee side plank",
    "muscle": "Obliques",
    "equipment": "Bodyweight",
    "tags": [
      "floor",
      "balance"
    ],
    "description": "Lie on your side supported by one forearm and bent knees, then lift your hips.",
    "timed": true
  },
  {
    "id": "side-plank-hip-lift",
    "name": "Side plank hip lift",
    "muscle": "Obliques",
    "equipment": "Bodyweight",
    "tags": [
      "floor",
      "balance"
    ],
    "description": "From a forearm side plank, lower your hips slightly and lift them with control."
  },
  {
    "id": "standing-side-crunch",
    "name": "Standing side crunch",
    "muscle": "Obliques",
    "equipment": "Bodyweight",
    "tags": [
      "balance",
      "knee_bend"
    ],
    "description": "Bring one knee toward the elbow on the same side without leaning forward."
  },
  {
    "id": "dumbbell-side-bend",
    "name": "Dumbbell side bend",
    "muscle": "Obliques",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Hold one weight by your side and make a small controlled side bend, then return."
  },
  {
    "id": "kettlebell-side-bend",
    "name": "Kettlebell side bend",
    "muscle": "Obliques",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Hold the bell at one side and bend slightly sideways, then return upright."
  },
  {
    "id": "side-lying-hip-abduction",
    "name": "Side-lying hip abduction",
    "muscle": "Hip muscles",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie on your side and raise your top leg without rolling your pelvis backward."
  },
  {
    "id": "clamshell",
    "name": "Clamshell",
    "muscle": "Hip muscles",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie on your side with knees bent and open the top knee while keeping feet together."
  },
  {
    "id": "band-clamshell",
    "name": "Banded clamshell",
    "muscle": "Hip muscles",
    "equipment": "Resistance band",
    "tags": [
      "floor"
    ],
    "description": "With a loop band above bent knees, lie on your side and open the top knee."
  },
  {
    "id": "band-lateral-walk",
    "name": "Banded lateral walk",
    "muscle": "Hip muscles",
    "equipment": "Resistance band",
    "tags": [
      "knee_bend",
      "balance"
    ],
    "description": "Place a loop band above your knees and take small sideways steps with knees soft."
  },
  {
    "id": "standing-hip-abduction",
    "name": "Standing hip abduction",
    "muscle": "Hip muscles",
    "equipment": "Bodyweight",
    "tags": [
      "balance"
    ],
    "description": "Stand tall near stable support and lift one leg sideways without leaning."
  },
  {
    "id": "barbell-drag-curl",
    "name": "Barbell drag curl",
    "muscle": "Biceps",
    "equipment": "Barbell",
    "tags": [
      "wrist_load"
    ],
    "description": "Slide the bar close to your torso as you curl, allowing elbows to move slightly backward."
  },
  {
    "id": "kettlebell-hammer-curl",
    "name": "Kettlebell hammer curl",
    "muscle": "Biceps",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Hold the bell by its horns with palms inward and curl without swinging."
  },
  {
    "id": "seated-kettlebell-curl",
    "name": "Seated kettlebell curl",
    "muscle": "Biceps",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Sit on a stable chair and curl a light bell with both hands, keeping elbows steady.",
    "requiredEquipment": [
      "Chair"
    ]
  },
  {
    "id": "band-hammer-curl",
    "name": "Band hammer curl",
    "muscle": "Biceps",
    "equipment": "Resistance band",
    "tags": [
      "wrist_load"
    ],
    "description": "Stand on the band, keep palms facing inward and curl its ends upward."
  },
  {
    "id": "band-concentration-curl",
    "name": "Band concentration curl",
    "muscle": "Biceps",
    "equipment": "Resistance band",
    "tags": [
      "wrist_load"
    ],
    "description": "Sit with the band under one foot, support an elbow on your thigh and curl.",
    "requiredEquipment": [
      "Chair"
    ]
  },
  {
    "id": "barbell-reverse-lunge",
    "name": "Barbell front-rack reverse lunge",
    "muscle": "Quads",
    "equipment": "Barbell",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "Hold a manageable bar at your front shoulders, step back and lower into a lunge."
  },
  {
    "id": "barbell-split-squat",
    "name": "Barbell front-rack split squat",
    "muscle": "Quads",
    "equipment": "Barbell",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "Hold a manageable bar at your front shoulders in a split stance and lower straight down."
  },
  {
    "id": "kettlebell-front-squat",
    "name": "Kettlebell front-rack squat",
    "muscle": "Quads",
    "equipment": "Kettlebell",
    "tags": [
      "knee_bend",
      "wrist_load"
    ],
    "description": "Rack the bell at one shoulder, brace your torso and squat with control."
  },
  {
    "id": "kettlebell-reverse-lunge",
    "name": "Kettlebell reverse lunge",
    "muscle": "Quads",
    "equipment": "Kettlebell",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "Hold the bell at your chest, step backward and lower into a controlled lunge."
  },
  {
    "id": "band-split-squat",
    "name": "Band split squat",
    "muscle": "Quads",
    "equipment": "Resistance band",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "Stand on the band with your front foot, hold its ends and lower in a split stance."
  },
  {
    "id": "band-front-squat",
    "name": "Band front squat",
    "muscle": "Quads",
    "equipment": "Resistance band",
    "tags": [
      "knee_bend",
      "wrist_load"
    ],
    "description": "Stand on the band with ends held at shoulder height, squat down and stand."
  },
  {
    "id": "chair-supported-squat",
    "name": "Chair-supported squat",
    "muscle": "Quads",
    "equipment": "Chair",
    "tags": [
      "knee_bend"
    ],
    "description": "Hold the back of a stable chair for support as you squat down and stand."
  },
  {
    "id": "chair-supported-split-squat",
    "name": "Chair-supported split squat",
    "muscle": "Quads",
    "equipment": "Chair",
    "tags": [
      "knee_bend",
      "balance"
    ],
    "description": "Hold a stable chair, take a split stance and bend both knees to lower then rise."
  },
  {
    "id": "barbell-good-morning",
    "name": "Barbell front-held good morning",
    "muscle": "Hamstrings",
    "equipment": "Barbell",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Hold a light bar in front against your torso and hinge your hips back without rounding."
  },
  {
    "id": "barbell-staggered-rdl",
    "name": "Barbell staggered-stance Romanian deadlift",
    "muscle": "Hamstrings",
    "equipment": "Barbell",
    "tags": [
      "hip_hinge",
      "balance",
      "wrist_load"
    ],
    "description": "Use a staggered stance with rear toes supporting balance, hinge back and stand."
  },
  {
    "id": "dumbbell-staggered-rdl",
    "name": "Dumbbell staggered-stance Romanian deadlift",
    "muscle": "Hamstrings",
    "equipment": "Dumbbells",
    "tags": [
      "hip_hinge",
      "balance",
      "wrist_load"
    ],
    "description": "Use rear toes for support, hinge over your front leg with weights near your thighs."
  },
  {
    "id": "dumbbell-single-leg-rdl",
    "name": "Dumbbell single-leg Romanian deadlift",
    "muscle": "Hamstrings",
    "equipment": "Dumbbells",
    "tags": [
      "hip_hinge",
      "balance",
      "wrist_load"
    ],
    "description": "Balance on one leg, hinge forward as the other leg reaches back, then stand."
  },
  {
    "id": "kettlebell-staggered-rdl",
    "name": "Kettlebell staggered-stance Romanian deadlift",
    "muscle": "Hamstrings",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "balance",
      "wrist_load"
    ],
    "description": "Hold the bell in front with rear toes supporting balance and hinge over your front leg."
  },
  {
    "id": "kettlebell-single-leg-rdl",
    "name": "Kettlebell single-leg Romanian deadlift",
    "muscle": "Hamstrings",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "balance",
      "wrist_load"
    ],
    "description": "Hold the bell near your standing leg and hinge as the other leg extends back."
  },
  {
    "id": "band-staggered-rdl",
    "name": "Band staggered-stance Romanian deadlift",
    "muscle": "Hamstrings",
    "equipment": "Resistance band",
    "tags": [
      "hip_hinge",
      "balance",
      "wrist_load"
    ],
    "description": "Stand on the band with the front foot and hinge back using rear toes for support."
  },
  {
    "id": "band-good-morning",
    "name": "Band front-held good morning",
    "muscle": "Hamstrings",
    "equipment": "Resistance band",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Stand on the band, hold ends close to your chest and hinge your hips back."
  },
  {
    "id": "bridge-walkout",
    "name": "Glute bridge heel walkout",
    "muscle": "Hamstrings",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Raise your hips from a bridge and take small heel steps out and back with control."
  },
  {
    "id": "dumbbell-frog-pump",
    "name": "Dumbbell frog pump",
    "muscle": "Glutes",
    "equipment": "Dumbbells",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie with soles together and knees open, secure a weight at your hips and lift gently."
  },
  {
    "id": "dumbbell-sumo-deadlift",
    "name": "Dumbbell sumo deadlift",
    "muscle": "Glutes",
    "equipment": "Dumbbells",
    "tags": [
      "hip_hinge",
      "knee_bend",
      "wrist_load"
    ],
    "description": "Hold weights between your legs in a wide stance and stand by extending your hips."
  },
  {
    "id": "kettlebell-glute-bridge",
    "name": "Kettlebell glute bridge",
    "muscle": "Glutes",
    "equipment": "Kettlebell",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie with knees bent, secure the bell across your hips and raise them with control."
  },
  {
    "id": "band-standing-kickback",
    "name": "Band standing kickback",
    "muscle": "Glutes",
    "equipment": "Resistance band",
    "tags": [
      "balance"
    ],
    "description": "Place a loop band around your ankles and move one leg back without arching your back."
  },
  {
    "id": "band-quadruped-kickback",
    "name": "Band quadruped kickback",
    "muscle": "Glutes",
    "equipment": "Resistance band",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "With a loop band above your knees, extend one bent leg backward from hands and knees."
  },
  {
    "id": "chair-single-leg-calf-raise",
    "name": "Chair-supported single-leg calf raise",
    "muscle": "Calves",
    "equipment": "Chair",
    "tags": [
      "balance"
    ],
    "description": "Hold a stable chair, lift one foot and raise then lower the heel of your standing leg."
  },
  {
    "id": "chair-standing-calf-raise",
    "name": "Chair-supported standing calf raise",
    "muscle": "Calves",
    "equipment": "Chair",
    "tags": [
      "balance"
    ],
    "description": "Hold a stable chair with both feet planted and raise then lower both heels."
  },
  {
    "id": "single-leg-dumbbell-calf-raise",
    "name": "Single-leg dumbbell calf raise",
    "muscle": "Calves",
    "equipment": "Dumbbells",
    "tags": [
      "balance",
      "wrist_load"
    ],
    "description": "Hold a dumbbell and raise then lower the heel of one foot near stable support."
  },
  {
    "id": "seated-kettlebell-calf-raise",
    "name": "Seated kettlebell calf raise",
    "muscle": "Calves",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Sit on a stable chair, secure a bell on your thigh and raise then lower your heel.",
    "requiredEquipment": [
      "Chair"
    ]
  },
  {
    "id": "single-leg-kettlebell-calf-raise",
    "name": "Single-leg kettlebell calf raise",
    "muscle": "Calves",
    "equipment": "Kettlebell",
    "tags": [
      "balance",
      "wrist_load"
    ],
    "description": "Hold the bell at your side and raise then lower one heel near stable support."
  },
  {
    "id": "single-leg-bodyweight-calf-raise-bent-knee",
    "name": "Bent-knee calf raise",
    "muscle": "Calves",
    "equipment": "Bodyweight",
    "tags": [
      "knee_bend",
      "balance"
    ],
    "description": "Keep knees slightly bent and raise both heels before lowering with control."
  },
  {
    "id": "kettlebell-two-hand-floor-press",
    "name": "Two-hand kettlebell floor press",
    "muscle": "Chest",
    "equipment": "Kettlebell",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie on the floor, grip the bell securely with both hands and press above your chest."
  },
  {
    "id": "kettlebell-floor-pullover",
    "name": "Kettlebell floor pullover",
    "muscle": "Chest",
    "equipment": "Kettlebell",
    "tags": [
      "floor",
      "overhead",
      "wrist_load"
    ],
    "description": "Lie on the floor and guide a light bell from above your chest toward overhead and back."
  },
  {
    "id": "band-floor-press",
    "name": "Band floor press",
    "muscle": "Chest",
    "equipment": "Resistance band",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie with the band across your upper back under your arms and press its ends upward."
  },
  {
    "id": "band-around-back-fly",
    "name": "Band-around-back chest fly",
    "muscle": "Chest",
    "equipment": "Resistance band",
    "tags": [
      "wrist_load"
    ],
    "description": "Loop the band around your upper back and bring softly bent arms together in front."
  },
  {
    "id": "barbell-underhand-row",
    "name": "Underhand barbell row",
    "muscle": "Back",
    "equipment": "Barbell",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Hinge forward holding the bar palms up and pull toward your lower ribs."
  },
  {
    "id": "barbell-wide-grip-row",
    "name": "Wide-grip barbell row",
    "muscle": "Back",
    "equipment": "Barbell",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Use a wider grip, hinge with a flat back and pull the bar toward your upper abdomen."
  },
  {
    "id": "prone-t-raise",
    "name": "Prone T raise",
    "muscle": "Back",
    "equipment": "Bodyweight",
    "tags": [
      "floor"
    ],
    "description": "Lie face down with arms out to the sides and gently lift your arms without shrugging."
  },
  {
    "id": "prone-reverse-snow-angel",
    "name": "Prone reverse snow angel",
    "muscle": "Back",
    "equipment": "Bodyweight",
    "tags": [
      "floor",
      "overhead"
    ],
    "description": "Lie face down and sweep your arms slowly from your sides toward overhead."
  },
  {
    "id": "chest-supported-dumbbell-row",
    "name": "Incline-bench chest-supported dumbbell row",
    "muscle": "Back",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Lie chest down on a stable incline bench, pull dumbbells toward your ribs, then lower with control.",
    "requiredEquipment": [
      "Adjustable bench"
    ]
  },
  {
    "id": "chair-supported-kettlebell-row",
    "name": "Chair-supported kettlebell row",
    "muscle": "Back",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Brace one hand on a stable chair, hinge forward and pull the bell toward your hip.",
    "requiredEquipment": [
      "Chair"
    ]
  },
  {
    "id": "kettlebell-elbows-out-row",
    "name": "Kettlebell elbows-out row",
    "muscle": "Back",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Hinge forward, grip the bell with both hands and pull toward your upper abdomen."
  },
  {
    "id": "band-seated-row",
    "name": "Seated band row",
    "muscle": "Back",
    "equipment": "Resistance band",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Sit with the band securely looped around your feet and pull ends toward your ribs."
  },
  {
    "id": "kettlebell-seated-press",
    "name": "Seated kettlebell shoulder press",
    "muscle": "Shoulders",
    "equipment": "Kettlebell",
    "tags": [
      "overhead",
      "wrist_load"
    ],
    "description": "Sit upright on a stable chair and press the bell from your shoulder overhead.",
    "requiredEquipment": [
      "Chair"
    ]
  },
  {
    "id": "kettlebell-front-raise",
    "name": "Two-hand kettlebell front raise",
    "muscle": "Shoulders",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Hold a light bell with both hands and raise it to shoulder height without swinging."
  },
  {
    "id": "band-front-raise",
    "name": "Band front raise",
    "muscle": "Shoulders",
    "equipment": "Resistance band",
    "tags": [
      "wrist_load"
    ],
    "description": "Stand on the band and raise your arms in front to shoulder height, then lower."
  },
  {
    "id": "knee-close-grip-push-up",
    "name": "Kneeling close-grip push-up",
    "muscle": "Triceps",
    "equipment": "Bodyweight",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Support yourself on knees with hands close together and lower then press up."
  },
  {
    "id": "wall-close-grip-push-up",
    "name": "Wall close-grip push-up",
    "muscle": "Triceps",
    "equipment": "Bodyweight",
    "tags": [
      "wrist_load"
    ],
    "description": "Place hands close together on a wall and bend then straighten your elbows."
  },
  {
    "id": "kettlebell-lying-triceps-extension",
    "name": "Lying kettlebell triceps extension",
    "muscle": "Triceps",
    "equipment": "Kettlebell",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie on the floor holding a light bell with both hands and bend then extend elbows."
  },
  {
    "id": "kettlebell-triceps-kickback",
    "name": "Kettlebell triceps kickback",
    "muscle": "Triceps",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Hinge forward, keep your upper arm beside your torso and straighten your elbow."
  },
  {
    "id": "band-triceps-kickback",
    "name": "Band triceps kickback",
    "muscle": "Triceps",
    "equipment": "Resistance band",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Stand on the band, hinge forward and extend your elbow with the upper arm still."
  },
  {
    "id": "band-lying-triceps-extension",
    "name": "Lying band triceps extension",
    "muscle": "Triceps",
    "equipment": "Resistance band",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie with the band secured across your upper back and extend elbows above your chest."
  },
  {
    "id": "barbell-reverse-wrist-curl",
    "name": "Barbell reverse wrist curl",
    "muscle": "Forearms",
    "equipment": "Barbell",
    "tags": [
      "wrist_load"
    ],
    "description": "Support forearms palms down and raise then lower your wrists with a light bar."
  },
  {
    "id": "barbell-static-hold",
    "name": "Barbell static hold",
    "muscle": "Forearms",
    "equipment": "Barbell",
    "tags": [
      "wrist_load"
    ],
    "description": "Stand tall holding a manageable bar at thigh height with wrists steady.",
    "timed": true
  },
  {
    "id": "kettlebell-farmer-hold",
    "name": "Two-hand kettlebell hold",
    "muscle": "Forearms",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Stand tall gripping the bell in both hands in front of your thighs.",
    "timed": true
  },
  {
    "id": "kettlebell-single-arm-rack-hold",
    "name": "Kettlebell front-rack hold",
    "muscle": "Forearms",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Hold the bell securely at your shoulder, keeping your wrist straight and torso tall.",
    "timed": true
  },
  {
    "id": "dumbbell-suitcase-march",
    "name": "Dumbbell suitcase march",
    "muscle": "Core",
    "equipment": "Dumbbells",
    "tags": [
      "balance",
      "wrist_load"
    ],
    "description": "Hold a dumbbell at one side and march slowly without leaning sideways."
  },
  {
    "id": "dumbbell-plank-drag",
    "name": "Dumbbell plank drag",
    "muscle": "Core",
    "equipment": "Dumbbells",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "From a stable high plank, drag a dumbbell across underneath you without twisting."
  },
  {
    "id": "kettlebell-front-rack-march",
    "name": "Kettlebell front-rack march",
    "muscle": "Core",
    "equipment": "Kettlebell",
    "tags": [
      "balance",
      "wrist_load"
    ],
    "description": "Hold the bell at one shoulder and march slowly while keeping your ribs down."
  },
  {
    "id": "kettlebell-seated-hold",
    "name": "Seated kettlebell anti-rotation hold",
    "muscle": "Core",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Sit upright on a stable chair, hold a light bell in front and keep your trunk steady.",
    "requiredEquipment": [
      "Chair"
    ],
    "timed": true
  },
  {
    "id": "chair-seated-crunch",
    "name": "Chair seated crunch",
    "muscle": "Abdominals",
    "equipment": "Chair",
    "tags": [],
    "description": "Sit on a stable chair and gently curl your ribs toward your pelvis, then sit tall."
  },
  {
    "id": "chair-alternating-knee-lift",
    "name": "Chair alternating knee lift",
    "muscle": "Abdominals",
    "equipment": "Chair",
    "tags": [
      "knee_bend"
    ],
    "description": "Sit upright on a stable chair and lift one bent knee at a time without rocking."
  },
  {
    "id": "dumbbell-side-plank-hold",
    "name": "Dumbbell side plank hold",
    "muscle": "Obliques",
    "equipment": "Dumbbells",
    "tags": [
      "floor",
      "balance",
      "wrist_load"
    ],
    "description": "From a forearm side plank, secure a light dumbbell on your top hip and hold.",
    "timed": true
  },
  {
    "id": "dumbbell-seated-rotation",
    "name": "Seated dumbbell rotation",
    "muscle": "Obliques",
    "equipment": "Dumbbells",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Sit with feet planted and slowly turn your torso side to side holding a light weight."
  },
  {
    "id": "kettlebell-side-plank-hold",
    "name": "Kettlebell side plank hold",
    "muscle": "Obliques",
    "equipment": "Kettlebell",
    "tags": [
      "floor",
      "balance",
      "wrist_load"
    ],
    "description": "From a forearm side plank, secure a light bell on your top hip and keep hips lifted.",
    "timed": true
  },
  {
    "id": "kettlebell-seated-rotation",
    "name": "Seated kettlebell rotation",
    "muscle": "Obliques",
    "equipment": "Kettlebell",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Sit with feet planted and turn your torso side to side with a light bell held close."
  },
  {
    "id": "band-standing-hip-abduction",
    "name": "Band standing hip abduction",
    "muscle": "Hip muscles",
    "equipment": "Resistance band",
    "tags": [
      "balance"
    ],
    "description": "Place a loop band around your ankles and move one leg sideways without leaning."
  },
  {
    "id": "bench-supported-dumbbell-row",
    "name": "Flat-bench supported dumbbell row",
    "muscle": "Back",
    "equipment": "Dumbbells",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "requiredEquipment": [
      "Bench"
    ],
    "description": "Support one hand and knee on a flat bench, keep your back level and pull the dumbbell toward your hip."
  },
  {
    "id": "seated-bench-dumbbell-shoulder-press",
    "name": "Seated flat-bench dumbbell shoulder press",
    "muscle": "Shoulders",
    "equipment": "Dumbbells",
    "tags": [
      "overhead",
      "wrist_load"
    ],
    "requiredEquipment": [
      "Bench"
    ],
    "description": "Sit upright on a stable flat bench, start dumbbells at your shoulders and press overhead without arching your back."
  },
  {
    "id": "bench-incline-push-up",
    "name": "Incline push-up with hands on bench",
    "muscle": "Chest",
    "equipment": "Bench",
    "tags": [
      "wrist_load"
    ],
    "requiredEquipment": [],
    "description": "Place your hands on a stable flat bench, keep your body straight, lower your chest toward the bench and press away."
  },
  {
    "id": "incline-dumbbell-bench-press",
    "name": "Incline dumbbell bench press",
    "muscle": "Chest",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "requiredEquipment": [
      "Adjustable bench"
    ],
    "description": "Set an adjustable bench to a comfortable incline, lower dumbbells beside your chest and press upward."
  },
  {
    "id": "bench-hip-thrust",
    "name": "Bodyweight bench hip thrust",
    "muscle": "Glutes",
    "equipment": "Bench",
    "tags": [
      "knee_bend"
    ],
    "requiredEquipment": [],
    "description": "Rest your upper back against a stable flat bench with feet planted, lower your hips and drive them upward with control."
  },
  {
    "id": "seated-bench-dumbbell-calf-raise",
    "name": "Seated flat-bench dumbbell calf raise",
    "muscle": "Calves",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "requiredEquipment": [
      "Bench"
    ],
    "description": "Sit on a flat bench with feet planted, secure light dumbbells on your thighs, then raise and lower your heels."
  },
  {
    "id": "dumbbell-forward-lunge",
    "name": "Dumbbell forward lunge",
    "muscle": "Quads",
    "equipment": "Dumbbells",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "Hold weights at your sides, step forward and lower both knees under control, then push back to standing.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "dumbbell-reverse-lunge",
    "name": "Dumbbell reverse lunge",
    "muscle": "Quads",
    "equipment": "Dumbbells",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "With weights at your sides, step one foot back and lower, then return through the front leg.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "dumbbell-lateral-lunge",
    "name": "Dumbbell lateral lunge",
    "muscle": "Quads",
    "equipment": "Dumbbells",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "Hold weights at your sides, step sideways and sit into that hip while the other leg stays long, then return.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "dumbbell-suitcase-deadlift",
    "name": "Dumbbell suitcase deadlift",
    "muscle": "Glutes",
    "equipment": "Dumbbells",
    "tags": [
      "hip_hinge",
      "knee_bend",
      "wrist_load"
    ],
    "description": "Lift one dumbbell from beside your foot by hinging and bending your knees without leaning sideways; repeat on both sides.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "dumbbell-bench-hip-thrust",
    "name": "Dumbbell bench hip thrust",
    "muscle": "Glutes",
    "equipment": "Dumbbells",
    "tags": [
      "knee_bend",
      "wrist_load"
    ],
    "description": "Rest your upper back on a secured bench, hold a padded dumbbell across your hips and lift without arching your back.",
    "requiredEquipment": [
      "Bench"
    ],
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "dumbbell-flat-bench-fly",
    "name": "Flat-bench dumbbell chest fly",
    "muscle": "Chest",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Lie supported on a flat bench, open softly bent arms to a comfortable chest-level position, then bring the weights together.",
    "requiredEquipment": [
      "Bench"
    ],
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "dumbbell-flat-bench-pullover",
    "name": "Flat-bench dumbbell pullover",
    "muscle": "Chest",
    "equipment": "Dumbbells",
    "tags": [
      "overhead",
      "wrist_load"
    ],
    "description": "Lie lengthwise on a flat bench and lower one dumbbell from above your chest behind your head only as far as you control.",
    "requiredEquipment": [
      "Bench"
    ],
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "incline-bench-dumbbell-reverse-fly",
    "name": "Incline-bench dumbbell reverse fly",
    "muscle": "Back",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Lie chest-down on a low incline bench, raise lightly bent arms out to the sides and lower slowly.",
    "requiredEquipment": [
      "Adjustable bench"
    ],
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "dumbbell-incline-curl",
    "name": "Incline-bench dumbbell curl",
    "muscle": "Biceps",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Sit against an inclined backrest with arms hanging, curl without swinging your upper arms and lower slowly.",
    "requiredEquipment": [
      "Adjustable bench"
    ],
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "dumbbell-bench-triceps-extension",
    "name": "Flat-bench dumbbell triceps extension",
    "muscle": "Triceps",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Lie on a flat bench with weights above your chest, bend your elbows to lower them beside your head, then extend.",
    "requiredEquipment": [
      "Bench"
    ],
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "seated-bench-dumbbell-lateral-raise",
    "name": "Seated flat-bench dumbbell lateral raise",
    "muscle": "Shoulders",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Sit tall on a flat bench, lift light weights out to your sides below shoulder height, then lower without swinging.",
    "requiredEquipment": [
      "Bench"
    ],
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "dumbbell-shrug",
    "name": "Dumbbell shrug",
    "muscle": "Back",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load"
    ],
    "description": "Hold weights at your sides, lift your shoulders straight upward without rolling them, then lower slowly.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "dumbbell-farmer-carry",
    "name": "Dumbbell farmer carry",
    "muscle": "Forearms",
    "equipment": "Dumbbells",
    "tags": [
      "wrist_load",
      "balance"
    ],
    "description": "Walk slowly through a clear level space with weights at your sides and your torso upright.",
    "timed": true,
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/dumbbells/"
  },
  {
    "id": "kettlebell-forward-lunge",
    "name": "Kettlebell goblet forward lunge",
    "muscle": "Quads",
    "equipment": "Kettlebell",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "Hold the bell at your chest, step forward and lower both knees under control, then push back to standing.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/kettlebells/"
  },
  {
    "id": "kettlebell-split-squat",
    "name": "Kettlebell goblet split squat",
    "muscle": "Quads",
    "equipment": "Kettlebell",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "Hold the bell at your chest in a split stance, lower straight down by bending both knees, then stand without stepping.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/kettlebells/"
  },
  {
    "id": "kettlebell-lateral-lunge",
    "name": "Kettlebell goblet lateral lunge",
    "muscle": "Quads",
    "equipment": "Kettlebell",
    "tags": [
      "knee_bend",
      "balance",
      "wrist_load"
    ],
    "description": "Hold the bell at your chest, step sideways and sit into that hip, then push back to the middle.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/kettlebells/"
  },
  {
    "id": "kettlebell-suitcase-deadlift",
    "name": "Kettlebell suitcase deadlift",
    "muscle": "Glutes",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "knee_bend",
      "wrist_load"
    ],
    "description": "Lift the bell from beside one foot by hinging and bending your knees while keeping shoulders level; repeat on both sides.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/kettlebells/"
  },
  {
    "id": "kettlebell-bench-hip-thrust",
    "name": "Kettlebell bench hip thrust",
    "muscle": "Glutes",
    "equipment": "Kettlebell",
    "tags": [
      "knee_bend",
      "wrist_load"
    ],
    "description": "Rest your upper back on a secured bench, hold a padded bell across your hips and lift with feet planted.",
    "requiredEquipment": [
      "Bench"
    ],
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/kettlebells/"
  },
  {
    "id": "bench-supported-kettlebell-row",
    "name": "Flat-bench supported kettlebell row",
    "muscle": "Back",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "wrist_load"
    ],
    "description": "Support one hand and knee on a secured bench, pull the bell toward your hip and lower without rotating.",
    "requiredEquipment": [
      "Bench"
    ],
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/kettlebells/"
  },
  {
    "id": "kettlebell-flat-bench-press",
    "name": "Single-arm flat-bench kettlebell chest press",
    "muscle": "Chest",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Lie on a secured bench with feet planted and press one bell above your chest, keeping your wrist straight and torso still.",
    "requiredEquipment": [
      "Bench"
    ],
    "manualSelectionOnly": true,
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/kettlebells/"
  },
  {
    "id": "kettlebell-shrug",
    "name": "Kettlebell shrug",
    "muscle": "Back",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load"
    ],
    "description": "Hold a bell at your side, lift that shoulder straight up without leaning and lower slowly; repeat on both sides.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/kettlebells/"
  },
  {
    "id": "kettlebell-farmer-carry",
    "name": "Two-kettlebell farmer carry",
    "muscle": "Forearms",
    "equipment": "Kettlebell",
    "tags": [
      "wrist_load",
      "balance"
    ],
    "description": "Carry a bell in each hand through a clear level space, walking slowly with your torso upright.",
    "timed": true,
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/kettlebells/"
  },
  {
    "id": "kettlebell-dead-bug",
    "name": "Kettlebell dead bug",
    "muscle": "Core",
    "equipment": "Kettlebell",
    "tags": [
      "floor",
      "wrist_load"
    ],
    "description": "Lie on your back holding one bell steadily above your chest; lower alternating bent legs without lifting your lower back.",
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/equipment/kettlebells/"
  },
  {
    "id": "kettlebell-two-hand-swing",
    "name": "Two-hand kettlebell swing",
    "muscle": "Glutes",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "knee_bend",
      "wrist_load"
    ],
    "description": "Use a practiced hip hinge to drive the bell to chest height, then guide it back between your legs; keep the motion hip-driven.",
    "manualSelectionOnly": true,
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/391/swing/"
  },
  {
    "id": "kettlebell-single-arm-swing",
    "name": "Single-arm kettlebell swing",
    "muscle": "Glutes",
    "equipment": "Kettlebell",
    "tags": [
      "hip_hinge",
      "knee_bend",
      "wrist_load",
      "balance"
    ],
    "description": "With swing technique established, drive one bell to chest height from your hips while keeping shoulders and trunk controlled.",
    "manualSelectionOnly": true,
    "sourceUrl": "https://www.acefitness.org/resources/everyone/exercise-library/392/single-arm-swing/"
  }
];
