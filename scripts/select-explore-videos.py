"""Select fixed, metadata-verified links; infer only title-supported filter tags.

Keeps the source title and discovery evidence in the review manifest rather than
repeating creator promises about weight loss, cures, or guaranteed results.
"""
import collections
import json
import math
import re
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'output/explore-video-curation'
NAMES={'meditation':'Guided Meditation','yoga':'Yoga Practice','stretching':'Stretching & Mobility','strength':'Strength Workout','cardio':'Cardio Workout','running':'Running Session','pilates':'Pilates Session','zumba':'Zumba Dance Session','calisthenics':'Calisthenics Practice'}
RULES={
 'Beginner':r'beginner|basic|getting started|introduction', 'Intermediate':r'intermediate', 'Advanced':r'advanced',
 'Full body':r'full.?body|total.?body', 'Upper body':r'upper.?body', 'Lower body':r'lower.?body|legs? workout',
 'Core':r'\bcore\b|\babs?\b|abdominal', 'Hips':r'\bhips?\b', 'Back':r'\bback\b', 'Shoulders':r'shoulder', 'Legs':r'\blegs?\b|hamstring|quadriceps',
 'Bodyweight':r'body.?weight|no equipment', 'Dumbbells':r'dumbbell', 'Kettlebells':r'kettlebell', 'Barbell':r'barbell',
 'Resistance bands':r'resistance bands?|band workout', 'Resistance band':r'resistance bands?|band pilates',
 'Circuit':r'circuit', 'Traditional sets':r'traditional sets|straight sets', 'Follow along':r'follow.?along|real.?time',
 'Mindfulness':r'mindful', 'Breath awareness':r'breath|breathe', 'Body awareness':r'body.?scan|body awareness', 'Self-compassion':r'self.?compassion|loving.?kindness',
 'Hatha':r'hatha', 'Vinyasa':r'vinyasa|yoga flow', 'Yin':r'\byin\b', 'Restorative':r'restorative', 'Chair yoga':r'chair yoga',
 'Flexibility':r'flexib', 'Balance':r'balance', 'Relaxation':r'relax|bedtime|wind down',
 'Static stretching':r'static|hold stretch', 'Dynamic stretching':r'dynamic', 'Mobility':r'mobility', 'Warm up':r'warm.?up', 'Cool down':r'cool.?down',
 'Standing':r'standing', 'Seated':r'seated|chair', 'Floor':r'floor',
 'Walking workout':r'walk', 'Dance cardio':r'dance', 'Aerobics':r'aerobic', 'HIIT':r'hiit|high intensity interval', 'Kickboxing':r'kickbox',
 'Low impact':r'low.?impact', 'No jumping':r'no jumping', 'High impact':r'high.?impact', 'Standing only':r'all standing|standing only', 'Floor exercises':r'floor',
 'Run walk intervals':r'run.?walk|walk.?run', 'Easy run':r'easy run', 'Tempo run':r'tempo', 'Interval training':r'interval',
 'Treadmill':r'treadmill', 'Outdoor':r'outdoor', 'Technique drills':r'drills?|technique|form',
 'Mat Pilates':r'mat pilates|pilates mat|no equipment', 'Reformer Pilates':r'reformer', 'Small ball':r'small ball|mini ball|pilates ball', 'Light weights':r'light weights|pilates.*weights|weighted pilates',
 'Glutes':r'glutes?|booty|butt', 'Posture':r'posture', 'Standing Pilates':r'standing pilates', 'Floor Pilates':r'mat pilates|floor pilates',
 'Full class':r'full class|zumba class|zumba.*\b(?:30|40|45|60)\b|\b(?:30|40|45|60)\b.*zumba', 'Dance tutorial':r'tutorial|basic steps', 'Zumba Gold':r'zumba gold', 'Zumba Step':r'zumba step',
 'High energy':r'high energy', 'Salsa':r'salsa', 'Merengue':r'merengue', 'Cumbia':r'cumbia', 'Reggaeton':r'reggaeton',
 'No equipment':r'no equipment', 'Pull up bar':r'pull.?up|bar workout', 'Gymnastic rings':r'rings', 'Parallel bars':r'parallel bars',
 'Push up':r'push.?up', 'Pull up':r'pull.?up', 'Dips':r'\bdips?\b', 'Handstand':r'handstand', 'Muscle up':r'muscle.?up',
}
ALLOWED={
 'meditation':['Mindfulness','Breath awareness','Body awareness','Self-compassion'],
 'yoga':['Hatha','Vinyasa','Yin','Restorative','Chair yoga','Flexibility','Balance','Relaxation','Core'],
 'stretching':['Static stretching','Dynamic stretching','Mobility','Warm up','Cool down','Full body','Hips','Back','Shoulders','Legs','Standing','Seated','Floor'],
 'strength':['Bodyweight','Dumbbells','Kettlebells','Barbell','Resistance bands','Full body','Upper body','Lower body','Core','Circuit','Traditional sets','Follow along'],
 'cardio':['Walking workout','Dance cardio','Aerobics','HIIT','Kickboxing','Low impact','No jumping','High impact','Standing only','Floor exercises'],
 'running':['Run walk intervals','Easy run','Tempo run','Interval training','Warm up','Cool down','Treadmill','Outdoor','Follow along','Technique drills'],
 'pilates':['Mat Pilates','Reformer Pilates','Resistance band','Small ball','Light weights','Full body','Core','Glutes','Posture','Standing Pilates','Floor Pilates'],
 'zumba':['Full class','Dance tutorial','Zumba Gold','Zumba Step','Low impact','No jumping','High energy','Salsa','Merengue','Cumbia','Reggaeton'],
 'calisthenics':['No equipment','Pull up bar','Gymnastic rings','Parallel bars','Full body','Upper body','Lower body','Core','Push up','Pull up','Dips','Handstand','Muscle up'],
}
CHANNELS={
 'meditation':['Great Meditation','The Mindful Movement','Tara Brach','Headspace','Calm','Boho Beautiful Yoga','Lavendaire','The Honest Guys - Meditations - Relaxation','MindfulPeace','Goodful','Yoga With Adriene','Declutter The Mind','Dr. Kristin Neff','Caroline McCready','The Mindfulness Teacher','Boho Beautiful Meditation'],
 'yoga':['Yoga With Adriene','Yoga with Kassandra','Charlie Follows','Yoga With Bird','SarahBethYoga','Yoga With Tim','Fightmaster Yoga','Jess Yoga','Travis Eliot','SeniorShape Fitness','Move With Nicole','Devi Daly Yoga','Mady Morrison'],
 'stretching':['Tom Merrick','FitnessBlender','MadFit','Strength Side','HASfit','Mady Morrison','Tone and Tighten','WorkoutsbyDavid','SeniorShape Fitness','Yoga With Adriene','Pamela Reif','Chloe Ting','Strength Side Follow Alongs','Juice & Toya','mobility by julia reppel','Improved Health','Senior Fitness With Meredith','Eleni Fit','Yoga With Tim','Tom Peto Training'],
 'strength':['Caroline Girvan','HASfit','Juice & Toya','DANIELPT FITNESS','MadFit','BodyFit By Amy','Pamela Reif','Tom Peto Training','TIFF x DAN','FitnessBlender','MrandMrsMuscle','growingannanas','fitbymik','ACHV PEAK','Kaleigh Cohen Strength','Fraser Wilson','Alex Crockford','BullyJuice','Sydney Cummings Houdyshell','nourishmovelove'],
 'cardio':['FitnessBlender','PS Fit','Heather Robertson','HASfit','growwithjo','Walk at Home','Body Project','MadFit','growingannanas','Lucy Wyndham-Read','fitbymik','Chloe Ting','Pamela Reif','Improved Health','FightCamp','Get Fit With Rick','nourishmovelove','Caroline Girvan','The Fitness Marshall','TIFF x DAN','Juice & Toya','SeniorShape Fitness','Caroline Jordan','emi wong'],
 'running':['IBX Running','The Run Experience','Sunny Health & Fitness','The Running Channel','Run Better with Ash','mobility by julia reppel','Global Triathlon Network','Treadchic','Ben Parkes','Yoga With Tim','Yoga With Adriene','Mady Morrison','thegymbox','Move with Erin'],
 'pilates':['Move With Nicole','Pilates & Fitness TV','Lottie Murphy','Flow with Mira','Jessica Valant','The Girl With The Pilates Mat','Trifecta Pilates','Lidia Mera','IZZY SAMUEL','HolisticMovementPilates','Eleni Fit','SeniorShape Fitness','Bailey Brown','Nicole Pearce Movement'],
 'zumba':['Zumba Class','TaNa ZUMBA','Keep on Moving K.O.M.','We Keep Moving','Mark Kramer Pastrana','Zumba Sulu','Zumba with Dovydas','Zumba','FitAdd Fitness','Get Fit With Rick','Zumba Suzy','Marlon Alves','Claudio Lopez Utreras','JamieZumba','ZumbaDaze','Zin Joel Navarro','Lindsay Jay'],
 'calisthenics':['Tom Peto Training','FitnessFAQs','SaturnoMovement','Calisthenicmovement','CHRIS HERIA','THENX','CALISTHENICS FAMILY','GMB Fitness (Praxis)','MadFit','Caroline Girvan','Hybrid Calisthenics','Strength Side','Lucy Lismore','Tom Merrick','BullyJuice','Pamela Reif','Fraser Wilson'],
}

def suitable(v):
 title=v['sourceTitle']
 if v['creator'].strip() not in CHANNELS[v['category']]:return False
 if re.search(r'\bkids?\b|children|sesame|official (music )?video|\blyrics?\b|\bletra\b|convention|campaign video|\bQ&A\b|podcast|interview|reaction|ranked|what happens|changed my life|worth the hype|how to make.*treadmill|lose weight fast|belly fat quickly|burn.*\d+.*calories|\bDMT\b|pineal|subliminal|manifest|hypnosis|hypnotic',title,re.I):return False
 if v['category']=='running' and not re.search(r'workout|warm.?up|cool.?down|stretch|drill|technique|how to run|guided|treadmill|interval|tempo|easy run',title,re.I):return False
 if v['category']=='calisthenics' and re.search(r'hiit|cardio|train insane',title,re.I):return False
 return True

def tags(v):
 title=v['sourceTitle'].lower()
 return [tag for tag in ['Beginner','Intermediate','Advanced']+ALLOWED[v['category']] if re.search(RULES[tag],title)]

def record(v):
 ts=tags(v)
 focus=next((t for t in ['Full body','Upper body','Lower body','Core','Hips','Back','Shoulders','Legs'] if t in ts),'')
 equipment=next((t for t in ['Dumbbells','Kettlebells','Barbell','Resistance bands','Bodyweight','Reformer Pilates','Gymnastic rings','Parallel bars'] if t in ts),'')
 style=next((t for t in ['Hatha','Vinyasa','Yin','Restorative','Chair yoga','Zumba Gold','Zumba Step','Walking workout','Kickboxing'] if t in ts),'')
 title=' · '.join(t for t in [f"{math.ceil(v['seconds']/60)} min",equipment or style,focus,NAMES[v['category']]] if t)
 return {'id':v['id'],'category':v['category'],'title':title,'creator':v['creator'],'minutes':round(v['seconds']/60,2),'tags':ts,
  'description':f"{NAMES[v['category']]} from {v['creator']}. Review the creator's instructions and equipment requirements before starting.",
  'sourceUrl':v['url'],'viewCount':v['viewCount'],'metadataCheckedAt':v['metadataCheckedAt']}

if __name__=='__main__':
 verified=json.loads((OUT/'verified.json').read_text(encoding='utf-8'))
 chosen=[]; summary={}
 # Existing entries remain available for already-scheduled sessions.
 legacy_ids=set(re.findall(r"\['([A-Za-z0-9_-]{11})',",(ROOT/'src/data/curatedWorkouts.ts').read_text(encoding='utf-8')))
 used=set(legacy_ids)
 # Category-specific results first; no duplicate IDs in the shared catalog.
 for category in ['zumba','pilates','running','meditation','yoga','stretching','calisthenics','strength','cardio']:
  pool=sorted(verified[category],key=lambda v:-v['viewCount'])
  pool=[v for v in pool if v['id'] not in used and suitable(v)]
  selected={}
  # Retain multiple examples of each evidenced filter before filling popular picks.
  for tag in RULES:
   matches=[v for v in pool if tag in tags(v)]
   for v in matches[:2]:selected[v['id']]=v
  if len(selected)>100:raise ValueError(f'Too many coverage picks: {category}')
  for v in pool:
   if len(selected)>=100:break
   selected[v['id']]=v
  if len(selected)<100:raise ValueError(f'{category}: only {len(selected)} distinct verified candidates')
  items=sorted(selected.values(),key=lambda v:-v['viewCount'])
  chosen.extend(items);used.update(selected)
  summary[category]={'count':len(items),'filters':dict(collections.Counter(t for v in items for t in tags(v)))}
 data=sorted([record(v) for v in chosen],key=lambda v:-v['viewCount'])
 (ROOT/'src/data/expandedExploreVideos.ts').write_text("// Fixed public YouTube metadata snapshot. Regenerate only during deliberate curation.\nimport type { CuratedWorkout } from './curatedWorkouts';\n\nexport const EXPANDED_EXPLORE_VIDEOS: CuratedWorkout[] = "+json.dumps(data,ensure_ascii=False,indent=2)+';\n',encoding='utf-8')
 (OUT/'selected-review-manifest.json').write_text(json.dumps(chosen,ensure_ascii=False,indent=2),encoding='utf-8')
 (OUT/'summary.json').write_text(json.dumps(summary,indent=2),encoding='utf-8')
 print(json.dumps(summary,indent=2))
