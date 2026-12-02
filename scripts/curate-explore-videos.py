"""One-time public-metadata curation. No API key, downloads, or app runtime requests.

Writes candidates for review; publishing is a separate explicit source edit.
"""
import concurrent.futures as futures
import datetime
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output' / 'explore-video-curation'
OUT.mkdir(parents=True, exist_ok=True)
QUERIES = {
 'meditation': ['guided mindfulness meditation', 'Headspace meditation', 'self compassion meditation guided', 'body scan meditation guided', 'breath awareness meditation', '10 minute meditation guided', '20 minute guided meditation', 'guided meditation beginners', 'mindfulness meditation relaxation', 'guided meditation stress'],
 'yoga': ['yoga full class beginners', 'hatha yoga full class', 'vinyasa yoga flow full class', 'yin yoga full class', 'restorative yoga full class', 'chair yoga full class', 'yoga balance practice', 'yoga core practice', 'yoga flexibility full body', 'yoga relaxation bedtime'],
 'stretching': ['full body stretching follow along', 'dynamic stretching warm up', 'cool down stretching routine', 'hip mobility routine follow along', 'back mobility stretching routine', 'shoulder mobility routine follow along', 'legs stretching routine', 'seated stretching routine', 'standing stretching routine', 'full body flexibility beginner'],
 'strength': ['full body bodyweight workout no equipment', 'dumbbell full body workout follow along', 'kettlebell full body workout follow along', 'barbell full body workout follow along', 'resistance band full body workout', 'bodyweight upper body workout', 'bodyweight lower body workout', 'dumbbell upper body workout', 'kettlebell beginner workout', 'barbell strength workout circuit', 'resistance bands beginner workout', 'bodyweight core workout no equipment'],
 'cardio': ['low impact cardio workout no jumping', 'walking workout follow along', 'dance cardio workout full', 'aerobics workout follow along', 'HIIT workout no equipment', 'kickboxing workout follow along', 'standing cardio workout', 'beginner cardio workout', 'high impact cardio workout', 'cardio floor workout'],
 'running': ['treadmill run workout follow along', 'run walk intervals treadmill', 'beginner treadmill running workout', 'easy run treadmill guided', 'tempo run treadmill workout', 'interval running treadmill workout', 'running warm up follow along', 'running cool down routine', 'outdoor running technique drills', 'guided outdoor run workout'],
 'pilates': ['mat pilates full body workout', 'reformer pilates full workout', 'resistance band pilates workout', 'small ball pilates workout', 'light weights pilates workout', 'standing pilates workout', 'beginner pilates full body', 'pilates core workout', 'pilates glutes workout', 'pilates posture workout'],
 'zumba': ['zumba full class workout', 'zumba gold workout full class', 'zumba step workout', 'zumba beginner dance tutorial', 'zumba salsa workout', 'zumba merengue workout', 'zumba cumbia workout', 'zumba reggaeton workout', 'zumba low impact no jumping', 'zumba dance fitness class'],
 'calisthenics': ['calisthenics workout no equipment follow along', 'calisthenics pull up bar workout', 'gymnastic rings workout routine', 'parallel bars calisthenics workout', 'calisthenics push up tutorial', 'calisthenics pull up tutorial', 'calisthenics dips tutorial', 'calisthenics handstand tutorial', 'calisthenics muscle up tutorial', 'calisthenics beginner full body workout', 'bodyweight legs calisthenics workout', 'calisthenics core workout'],
}
EXTRA = {
 'meditation':['guided meditation self compassion Kristin Neff','guided meditation Tara Brach','guided meditation Jon Kabat Zinn','guided meditation The Mindful Movement','guided meditation Great Meditation','guided meditation Calm','guided meditation Headspace Andy','guided body scan mindfulness'],
 'yoga':['Yoga With Adriene yoga','Yoga with Kassandra yin yoga','Charlie Follows yoga flow','Yoga With Bird restorative yoga','SarahBethYoga chair yoga','Yoga With Tim hatha yoga','Fightmaster Yoga balance','Yoga With Adriene core'],
 'stretching':['Tom Merrick mobility follow along','Mady Morrison stretching','MadFit stretching routine','FitnessBlender cool down stretching','Movement by David flexibility routine','Strength Side mobility routine','standing stretches HASfit','seated stretching chair routine'],
 'strength':['Caroline Girvan dumbbell workout','HASfit barbell workout','FitnessBlender resistance band workout','Juice and Toya bodyweight strength','DanielPT kettlebell workout','BodyFit By Amy kettlebell workout','HASfit strength resistance band','Caroline Girvan bodyweight workout'],
 'cardio':['Body Project low impact cardio','growwithjo walking workout','MadFit dance cardio workout','FitnessBlender kickboxing workout','HASfit cardio workout','Popsugar aerobics workout','Heather Robertson HIIT workout','low impact cardio standing no equipment'],
 'running':['IBX Running treadmill workout','Sunny Health Fitness treadmill running','The Running Channel running drills','The Run Experience running drills','treadmill guided run 45 minute','treadmill run 60 minute workout','10 minute treadmill running workout','30 minute treadmill running workout'],
 'pilates':['Move With Nicole pilates','Jessica Valant pilates workout','Trifecta Pilates resistance band','John Garey reformer pilates workout','Pilates Body Raven light weights','Lottie Murphy pilates ball','standing pilates full workout','reformer pilates beginner follow along'],
 'zumba':['Zumba Sulu dance workout','We Keep Moving zumba gold','TaNa Zumba class','Zumba Marlon Alves class','Zumba Dovydas workout','Zumba Fitness full class beginner','zumba gold seated class','zumba step full class beginner'],
 'calisthenics':['FitnessFAQs calisthenics workout','Calisthenicmovement workout','Chris Heria calisthenics workout','THENX calisthenics workout','Hybrid Calisthenics exercise tutorial','GMB Fitness rings workout','Tom Peto calisthenics workout','Saturno Movement calisthenics workout','calisthenics full body beginner routine 30 minute','calisthenics upper body workout 20 minute','gymnastic rings beginner follow along workout','calisthenics lower body routine beginner','handstand beginner tutorial progression','muscle up tutorial bar progression','parallel bars dips technique tutorial','pull up bar follow along workout'],
}
for category, queries in EXTRA.items(): QUERIES[category].extend(queries)
RELEVANCE = {
 'meditation':r'meditation|mindfulness|body scan', 'yoga':r'yoga|vinyasa|hatha|restorative|yin ',
 'stretching':r'stretch|mobility|flexibility|warm.?up|cool.?down',
 'strength':r'dumbbell|kettlebell|barbell|resistance band|bodyweight|body weight|strength|no equipment|upper body|lower body',
 'cardio':r'cardio|hiit|walking|walk at home|aerobics|kickboxing|dance workout',
 'running':r'run|treadmill', 'pilates':r'pilates|reformer', 'zumba':r'zumba',
 'calisthenics':r'calisthenics|bodyweight|body weight|rings|push.?up|pull.?up|handstand|muscle.?up|dips|no equipment',
}

def fetch(url):
 for attempt in range(3):
  try:
   with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30) as response:
    return response.read().decode('utf-8')
  except Exception:
   if attempt == 2: raise
   time.sleep(attempt+1)

def text(value):
 return value.get('simpleText') or ''.join(item.get('text', '') for item in value.get('runs', []))

def walk(value):
 if isinstance(value, dict):
  if 'videoRenderer' in value: yield value['videoRenderer']
  for child in value.values(): yield from walk(child)
 elif isinstance(value, list):
  for child in value: yield from walk(child)

def search(task):
 category, query, popular = task
 # YouTube's public search page; most-viewed sort, not a runtime app search.
 url='https://www.youtube.com/results?'+urllib.parse.urlencode({'search_query':query,**({'sp':'CAM='} if popular else {})})
 page=fetch(url)
 match=re.search(r'(?:var )?ytInitialData\s*=\s*',page)
 if not match: raise ValueError('Missing public search metadata')
 data=json.JSONDecoder().raw_decode(page[match.end():])[0]
 result=[]
 for v in walk(data):
  ident=v.get('videoId',''); title=text(v.get('title',{})); length=text(v.get('lengthText',{}))
  if not re.fullmatch(r'[\w-]{11}',ident) or not re.fullmatch(r'\d+(?::\d+){1,2}',length): continue
  seconds=0
  for part in length.split(':'): seconds=seconds*60+int(part)
  if seconds < 180 or seconds > 7200: continue
  views=text(v.get('viewCountText',{}))
  if not re.fullmatch(r'[\d,]+ views?',views): continue
  # Avoid sensational medical promises and music-only/short-form results.
  if re.search(r'cure|heal trauma|DMT|pineal|manifest|subliminal|frequency|hz\b|music only|compilation|reaction|review|podcast',title,re.I): continue
  if not re.search(RELEVANCE[category], title, re.I): continue
  if category=='meditation' and re.search(r'music|hypnosis|hypnotic|chakra|kundalini|healing|kriya|om meditation',title,re.I): continue
  if category=='strength' and re.search(r'pilates|warm.?up|cool.?down|cardio|hiit',title,re.I): continue
  if category=='running' and re.search(r'music|scenery|scenic|virtual|game|minecraft',title,re.I): continue
  result.append({'id':ident,'category':category,'sourceTitle':title,'creator':text(v.get('ownerText',{})), 'seconds':seconds,'viewCount':int(re.sub(r'\D','',views)), 'query':query,'url':'https://www.youtube.com/watch?v='+ident})
 return category,result

def verify(v):
 cache=OUT/'metadata'/f"{v['id']}.json"
 try:
  if cache.exists(): meta=json.loads(cache.read_text(encoding='utf-8'))
  else:
   meta=json.loads(fetch('https://www.youtube.com/oembed?'+urllib.parse.urlencode({'url':v['url'],'format':'json'})))
   cache.parent.mkdir(exist_ok=True);cache.write_text(json.dumps(meta,ensure_ascii=False),encoding='utf-8')
  return {**v,'sourceTitle':meta['title'],'creator':meta['author_name'],'metadataCheckedAt':datetime.date.today().isoformat()}
 except Exception: return None

if __name__=='__main__':
 candidates={category:{} for category in QUERIES}
 with futures.ThreadPoolExecutor(max_workers=6) as pool:
  jobs={pool.submit(search,(cat,q,popular)):(cat,q,popular) for cat,queries in QUERIES.items() for q in queries for popular in [True,False]}
  for job in futures.as_completed(jobs):
   try:
    cat,items=job.result()
    for item in items:
     old=candidates[cat].get(item['id'])
     if old: old['queries']=sorted(set(old['queries']+[item['query']]))
     else: candidates[cat][item['id']]={**item,'queries':[item['query']]}
   except Exception as e: print('Search failed',jobs[job],str(e),flush=True)
 print('Candidate counts', {c:len(v) for c,v in candidates.items()},flush=True)
 (OUT/'candidates.json').write_text(json.dumps(candidates,ensure_ascii=False,indent=2),encoding='utf-8')
 verified={c:[] for c in QUERIES}
 with futures.ThreadPoolExecutor(max_workers=10) as pool:
  jobs=[pool.submit(verify,v) for cat in candidates.values() for v in cat.values()]
  for i,job in enumerate(futures.as_completed(jobs)):
   v=job.result()
   if v: verified[v['category']].append(v)
   if i%200==0: print('Metadata checked',i,flush=True)
 (OUT/'verified.json').write_text(json.dumps(verified,ensure_ascii=False,indent=2),encoding='utf-8')
 print('Verified counts',{c:len(v) for c,v in verified.items()},flush=True)
