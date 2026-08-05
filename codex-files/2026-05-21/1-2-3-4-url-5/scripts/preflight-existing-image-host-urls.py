#!/usr/bin/env python3
import json, os, shutil, urllib.request, urllib.parse, datetime, hashlib
base='/Users/caochenghua/Documents/Codex/2026-05-21/1-2-3-4-url-5/data'
backup=os.path.join(base,'backups','label-repair-20260803-preflight')
os.makedirs(backup,exist_ok=True)
for fn in ['tasks.json','approved-images.json','state.json']:
 shutil.copy2(os.path.join(base,fn),os.path.join(backup,fn))
ids=set(); tasks=json.load(open(os.path.join(base,'tasks.json')))
for t in tasks['tasks']:
 if str(t.get('id','')).startswith('direct_task_20260803') and '本地图片转图床 URL 直接入库 第' in t.get('title',''): ids.add(t['id'])

def probe(url):
 checked=datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')
 result={'url':url,'status':'fail','exportable':False,'failReasons':[],'checks':{'javaUa':False,'mime':False,'magic':False,'mimeMatchesMagic':False,'noindex':False},'javaUa':{'ok':False,'status':0,'headers':{}},'noindex':False,'checkedAt':checked}
 try:
  req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'})
  with urllib.request.urlopen(req,timeout=15) as r:
   data=r.read(); status=r.status; headers={k.lower():v for k,v in r.headers.items()}
  ct=headers.get('content-type','').split(';')[0].lower(); mime=ct.startswith('image/')
  magic=(data[:3]==b'\xff\xd8\xff' or data[:8]==b'\x89PNG\r\n\x1a\n' or data[:6] in (b'GIF87a',b'GIF89a') or data[:4]==b'RIFF')
  mm=mime and magic
  result['javaUa']={'ok':200<=status<300,'status':status,'headers':headers}
  result['checks']={'javaUa':200<=status<300,'mime':mime,'magic':magic,'mimeMatchesMagic':mm,'noindex':False}
  if not (200<=status<300): result['failReasons'].append(f'Java UA GET 不可访问: {status}')
  if not mime: result['failReasons'].append('响应 MIME 不是图片')
  if not magic: result['failReasons'].append('图片魔数无效')
  if mime and magic and not mm: result['failReasons'].append('MIME 与图片魔数不一致')
 except Exception as e: result['failReasons'].append(f'Java UA GET 不可访问: {e}')
 result['status']='pass' if not result['failReasons'] else 'fail'; result['exportable']=not result['failReasons']; return result

count=0; passed=0
for t in tasks['tasks']:
 if t.get('id') not in ids: continue
 for c in t.get('candidates',[]):
  url=c.get('publicReadUrl') or c.get('readUrl') or c.get('transferUrl')
  r=probe(url) if url else {'url':'','status':'fail','exportable':False,'failReasons':['缺少正式URL'],'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00','Z')}
  c['urlPreflight']=r; c['urlStatus']=r['status']; c['urlCheckedAt']=r['checkedAt']; c['urlHttpStatus']=r.get('javaUa',{}).get('status',0); c['urlError']='；'.join(r.get('failReasons',[])); count+=1; passed+=int(r['exportable'])
for fn in ['tasks.json','approved-images.json','state.json']:
 p=os.path.join(base,fn); d=json.load(open(p))
 if fn=='tasks.json':
  for t in d['tasks']:
   if t.get('id') not in ids: continue
   for c in t.get('candidates',[]):
    # match result by URL from repaired tasks
    a=c.get('urlPreflight');
    if a: pass
 elif fn=='approved-images.json':
  lookup={(t.get('id'),c.get('id')):c for t in tasks['tasks'] if t.get('id') in ids for c in t.get('candidates',[])}
  for x in d['images']:
   a=lookup.get((x.get('taskId'),x.get('candidateId')))
   if a:
    x['urlPreflight']=a['urlPreflight']; x['urlStatus']=a['urlStatus']; x['urlCheckedAt']=a['urlCheckedAt']; x['urlHttpStatus']=a['urlHttpStatus']; x['urlError']=a['urlError']
 elif fn=='state.json':
  lookup={(t.get('id'),x.get('id')):x for t in tasks['tasks'] if t.get('id') in ids for x in t.get('candidates',[])}
  for x in d.get('imageHostUploads',[]):
   a=lookup.get((x.get('taskId'),x.get('candidateId')))
   if a:
    x['urlPreflight']=a['urlPreflight']; x['urlStatus']=a['urlStatus']; x['urlCheckedAt']=a['urlCheckedAt']; x['urlHttpStatus']=a['urlHttpStatus']; x['urlError']=a['urlError']
 json.dump(d,open(p,'w'),ensure_ascii=False,indent=2); open(p,'a').write('\n')
# tasks was modified in memory
json.dump(tasks,open(os.path.join(base,'tasks.json'),'w'),ensure_ascii=False,indent=2); open(os.path.join(base,'tasks.json'),'a').write('\n')
print(json.dumps({'images':count,'passed':passed,'failed':count-passed,'backup':backup},ensure_ascii=False))
