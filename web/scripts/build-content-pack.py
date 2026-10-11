import csv,json,re,pathlib,hashlib
root=pathlib.Path(__file__).resolve().parents[2]
source=root/'.test-artifacts/ecdict.csv'
version=(root/'.test-artifacts/ecdict-version.txt').read_text(encoding='utf-8-sig').strip()
seed={x['word'] for x in json.loads((root/'web/src/lib/ielts_seed.json').read_text(encoding='utf-8'))}
rows=[]
with source.open(encoding='utf-8-sig',newline='') as file:
 for row in csv.DictReader(file):
  word=row['word']
  if not re.fullmatch('[a-z]{2,20}',word) or word in seed or not row['translation']: continue
  rank=int(row['frq'] or 0)
  if rank<=0: continue
  rows.append((rank,{'word':word,'meaning_zh':row['translation'].replace('\\n','；')[:500],'phonetic':row['phonetic'],'example':'','frequency_rank':rank,'topics':row['tag'].split(),'family':[],'roots':[],'collocations':[],'memory_hooks':[]}))
rows.sort(key=lambda x:x[0])
pack={'format':'lexis.content-pack.v1','name':'ECDICT 常见词 1000（候选）','source_url':'https://github.com/skywind3000/ECDICT/tree/'+version,'license':'MIT; upstream assembled dictionary, individual entries not independently verified','version':version,'words':[x[1] for x in rows[:1000]]}
output=root/'web/src/lib/ecdict-common.json'
output.write_text(json.dumps(pack,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
license=(root/'.test-artifacts/ecdict-license.txt').read_text(encoding='utf-8-sig')
(root/'web/public/ECDICT-LICENSE.txt').write_text(license,encoding='utf-8')
(root/'docs/ECDICT_SOURCE.md').write_text('# ECDICT candidate vocabulary\n\nSource commit: '+version+'\n\nCSV SHA256: '+hashlib.sha256(source.read_bytes()).hexdigest()+'\n\nSelected 1000 lowercase entries by upstream frq rank, excluding legacy seeds. Translation and phonetic copied; no invented examples, CEFR, etymology or collocations. Upstream aggregated sources; source attribution does not establish per-entry authority. All entries remain candidates until user review. LICENSE bundled in web/public/ECDICT-LICENSE.txt. Rebuild: download pinned CSV/license/version files into .test-artifacts, run python web/scripts/build-content-pack.py.\n',encoding='utf-8')
print('Created',len(pack['words']),'candidate words; bytes',output.stat().st_size)
