"""Run at repo root with Python 3.11+. No network, secrets or production bindings."""
import sqlite3,csv,hashlib,json,sys,re,subprocess
from pathlib import Path as P
if not __debug__:raise SystemExit('Remove -O')
D=P('docs/phase0'); C=D/'contracts';G=D/'registers'
def load(p):return list(csv.DictReader(p.open(encoding='utf-8-sig')))
def obj(p):return json.loads(p.read_text())
def checkfail(db,q):
 try:db.execute(q)
 except sqlite3.IntegrityError:return
 raise AssertionError(q)
R=load(D/'baseline/Backlog-v3.csv'); W=load(G/'work.csv');AT=load(G/'scenarios.csv')
order={r['id']:int(r['order']) for r in W}
expected={f'REQ-{i:03}' for i in range(1,128)}|{f'LIVE-{i:02}' for i in range(1,15)}|{f'DEV-{i:02}' for i in range(1,31)}
assert len(R)==len(W)==len(order)==171 and expected==set(order)=={r['id'] for r in R}
assert set(order.values())==set(range(1,172))
# Delivery and formal acceptance are independent. The immutable baseline has no live-queue columns.
if 'delivery_state' in W[0]:
 delivery={'Unreconciled','Ready','In progress','Awaiting integration','Awaiting review','Testing',
           'Failed verification','Blocked','Awaiting owner decision','Explicitly deferred','Completed and verified'}
 implementation={'Unreconciled','Pending','Partial','Verified'}
 for row in W:
  assert row['delivery_state'] in delivery and row['local_implementation'] in implementation,row['id']
  if row['delivery_state']=='Unreconciled':
   assert row['local_implementation']=='Unreconciled',row['id']
  else:
   assert row['assigned'] and row['branch'] and row['next_action'],row['id']
   evidence=P(row['evidence'])
   assert row['evidence'] and not evidence.is_absolute() and '..' not in evidence.parts and evidence.is_file(),row['id']
  if row['delivery_state']=='Completed and verified':
   assert row['local_implementation']=='Verified' and row['state']!='Acceptance open' and row['reviewer'],row['id']
assert len(AT)==len({x['id'] for x in AT})==129
assert sum(x['id'].startswith('AT-') for x in AT)==65
assert {s['id'] for s in AT}=={s['scenario'] for s in load(G/'execution.csv')}
assert len(load(G/'decisions.csv'))==23
for r in R:
 k=r['id'];t=(D/'tickets'/(k+'.md')).read_text()
 assert r['acceptance_criterion'] in t and r['requirement'] in t
 for j in filter(None,r['depends_on'].split(';')):assert order[j]<order[k],(k,j)
for s in AT:assert set(s['requirements'].split(';'))<=expected
print('171 requirements and tickets, dependency order, 129 scenarios, 23 decisions OK')
baseline='--baseline' in sys.argv
activation='0003_owner_activation.sql'
for label,path,n in [('application','workers/application/migrations',17),('photography','studio-source/service/migrations',12)]:
 activation_contract=[]
 if label=='photography':
  assert (P(path)/activation).is_file()!=baseline,'Expected approved Studio activation migration on review checkout only'
  if not baseline:
   activation_contract=load(C/'columns-owner-activation.csv')
   assert {r['table'] for r in activation_contract}=={'photo_owner_activations','photo_owner_activation_events'}
   assert all(r['database']==label for r in activation_contract)
   n+=2
 db=sqlite3.connect(':memory:');db.execute('pragma foreign_keys=on')
 for f in sorted(P(path).glob('*.sql')):
  if label=='photography' and f.name==activation:
   # Existing memberships predate D16-A and must survive both ways.
   db.executescript("""INSERT INTO photo_studios VALUES ('legacy','Legacy','old-ref','owner','op','fixture');
   INSERT INTO photo_studio_memberships VALUES ('legacy','owner',1,'op','fixture'),('legacy','former',0,'op','fixture');""")
  db.executescript(f.read_text())
 names=[r[0] for r in db.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%'")]
 assert len(names)==n and list(db.execute('pragma integrity_check'))==[('ok',)],(label,len(names),n)
 contract=[r for r in load(C/'columns.csv') if r['database']==label]+activation_contract
 assert {(t,r[1],r[2],str(r[5])) for t in names for r in db.execute('pragma table_info("'+t+'")')}=={(r['table'],r['column'],r['sqlite_type'],r['primary_key_position']) for r in contract}
 for table in {r['table'] for r in activation_contract}:
  # Literal SQLite flags and SQL defaults, not product-required fields.
  flag_rows={(r[1],str(r[3]),'' if r[4] is None else r[4]) for r in db.execute('pragma table_info("'+table+'")')}
  assert flag_rows=={(r['column'],r['not_null_flag'],r['default_sql']) for r in activation_contract if r['table']==table},table
 if label=='photography':
  db.executescript("""INSERT INTO photo_studios VALUES ('a','A','pay-a','a','op','2026'),('b','B','pay-b','b','op','2026');
  INSERT INTO photo_clients VALUES ('ca','a','Synthetic','2026');
  INSERT INTO photo_projects VALUES ('pa','a','ca','Test','2026');""")
  checkfail(db,"INSERT INTO photo_projects VALUES ('pb','b','ca','Other','2026')")
  checkfail(db,"INSERT INTO photo_studios VALUES ('c','C','pay-a','c','op','2026')")
  if activation_contract:
   assert list(db.execute("SELECT subject,active FROM photo_studio_memberships WHERE studio_id='legacy' ORDER BY subject"))==[('former',0),('owner',1)]
   assert db.execute("SELECT 1 FROM photo_owner_activations WHERE studio_id='legacy'").fetchone() is None
   assert db.execute("SELECT generation,used_at FROM photo_owner_activations WHERE studio_id='a'").fetchone()==(0,None)
   checkfail(db,"INSERT INTO photo_studio_memberships VALUES ('a','a',1,'op','fixture')")
   assert db.execute("SELECT 1 FROM photo_studio_memberships WHERE studio_id='a'").fetchone() is None
   checkfail(db,"UPDATE photo_owner_activations SET generation=1,issued_by='op',issued_at=1000,expires_at=1001 WHERE studio_id='a'")
   db.execute("UPDATE photo_owner_activations SET generation=1,issued_by='op',issued_at=1000,expires_at=87400,token_digest='fixture' WHERE studio_id='a'")
   db.execute("UPDATE photo_owner_activations SET used_at=1100,token_digest=NULL WHERE studio_id='a'")
   assert list(db.execute("SELECT subject,active FROM photo_studio_memberships WHERE studio_id='a'"))==[('a',1)]
   assert list(db.execute("SELECT kind,actor,at FROM photo_owner_activation_events WHERE studio_id='a' ORDER BY at"))==[('issued','op',1000),('consumed','a',1100)]
   checkfail(db,"DELETE FROM photo_owner_activation_events WHERE studio_id='a' AND kind='issued'")
 else:
  db.execute("INSERT INTO invitations VALUES ('i','a','public','naadu','{}',1,1,1)")
  db.execute("INSERT INTO revisions VALUES ('r','i',1,'{}',1)")
  checkfail(db,"INSERT INTO revisions VALUES ('r2','i',1,'{}',1)")
  db.execute("INSERT INTO preview_grants VALUES ('g','a','i','r','key1','hash',1,'[]',100,3600100,NULL,'x')")
  for slot,end in [(1,3600100),(4,3600100),(2,7200100)]:
   checkfail(db,f"INSERT INTO preview_grants VALUES ('g2','a','i','r','key2','hash',{slot},'[]',100,{end},NULL,'y')")
 assert not list(db.execute('pragma foreign_key_check'))
 clone=sqlite3.connect(':memory:');clone.executescript('\n'.join(db.iterdump()))
 assert list(clone.execute('pragma integrity_check'))==[('ok',)]
 assert not list(clone.execute('pragma foreign_key_check'))
 for t in names:assert list(db.execute('select * from "'+t+'"'))==list(clone.execute('select * from "'+t+'"'))
 db.close();clone.close();print(label,n,'tables, synthetic constraints and SQLite dump restore OK')
for f in [C/'observed-main.json',C/'observed-studio.json',C/'proposed-vnext.json']:
 spec=obj(f);ops=[]
 for p,v in spec['paths'].items():
  for m,op in v.items():
   assert set(re.findall(r'{(\w+)}',p))=={x['name'] for x in op['parameters'] if x['in']=='path'}
   assert op['responses'] and m in ['get','head','post','patch','put','delete']
   ops.append(op['operationId'])
 assert len(ops)==len(set(ops));print(f.name,len(ops),'operations, structural check OK')
assert set(obj(C/'event.example.json'))==set(obj(C/'event.schema.json')['required'])
if baseline:
 for row in load(D/'evidence/source-hashes.csv'):
  if row['origin']=='pilot':continue
  f=P('studio-source' if row['origin']=='archive' else '.')/row['path']
  assert hashlib.sha256(f.read_bytes()).hexdigest()==row['sha256'],f
 print('Pinned source hashes OK')
