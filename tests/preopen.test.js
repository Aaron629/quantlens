const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {tradingPair,parseCalendar,signals,signalSnapshot,bulletin}=require('../scripts/preopen')
const {grade}=require('../web/ratings')
const at=day=>Date.parse(day+'T00:30:00Z')
async function test(){
  const now=at('2026-12-22')
  const pair=async()=>({today:'2026-12-22',previous:'2026-12-21'})
  const lines=async()=>['2330 台積電｜短線 80']
  assert.match(await bulletin(()=>now,pair,lines),/2026-12-21/)
  assert.equal(await bulletin(()=>now-1,pair,lines),null)
  assert.equal(await bulletin(()=>now+1800000,pair,lines),null)
  assert.equal(await bulletin(()=>now,pair,async()=>[]),null)
  assert.equal(await bulletin(()=>now,async()=>null,lines),null)
  const clock=[now,now+1800000]
  assert.equal(await bulletin(()=>clock.shift(),pair,lines),null)
  const calendar=async year=>new Set([year+'-12-25',year+'-01-01'])
  assert.equal(await tradingPair(at('2026-12-25'),calendar),null)
  assert.equal(await tradingPair(at('2026-12-26'),calendar),null)
  assert.equal((await tradingPair(at('2026-12-28'),calendar)).previous,'2026-12-24')
  assert.equal((await tradingPair(at('2027-01-04'),calendar)).previous,'2026-12-31')
  const sample={stat:'ok',data:[['2026-01-01','元旦'],['2026-01-02','國曆新年開始交易日'],['2026-02-11','農曆春節前最後交易日'],['2026-12-25','行憲紀念日']]}
  assert.equal(parseCalendar(sample,2026).size,2)
  assert.throws(()=>parseCalendar(sample,2027))
  const rows={2330:[['2026-12-18',100,1000],['2026-12-21',105,2000]]}
  const rate=(a,b)=>(_,swing)=>{const score=swing?b:a;return {score,label:grade(score)}}
  assert.deepEqual(signals(rows,'2026-12-21',rate(80,93)),['2330 台積電｜短線 80、波段 93｜收盤 105 元（+5%）・量 2 張'])
  assert.deepEqual(signals(rows,'2026-12-21',rate(79,80)),['2330 台積電｜波段 80｜收盤 105 元（+5%）・量 2 張'])
  assert.equal(signals(rows,'2026-12-21',rate(79,70)).length,0)
  assert.throws(()=>signals(rows,'2026-12-22',rate(80,90)))
  const snapshot=signalSnapshot(rows,'2026-12-21',rate(80,93))
  assert.deepEqual(snapshot.picks[0],{
    stock_id:'2330',name:'台積電',as_of_date:'2026-12-21',
    close:105,volume:2000,change_pct:5,scores:{short:80,swing:93}
  })
  assert.equal(snapshot.strategy_version,'ratings-v1')
  const fs=require('node:fs')
  const os=require('node:os')
  const dir=fs.mkdtempSync(join(os.tmpdir(),'quantlens-signal-'))
  process.env.SIGNAL_SNAPSHOT_PATH=join(dir,'signal.json')
  try{
    const message=await bulletin(()=>now,pair,async()=>snapshot)
    assert.match(message,/收盤 105 元/)
    const saved=JSON.parse(fs.readFileSync(process.env.SIGNAL_SNAPSHOT_PATH,'utf8'))
    assert.equal(saved.notification_date,'2026-12-22')
    assert.deepEqual(saved.picks,snapshot.picks)
    await assert.rejects(bulletin(()=>now,pair,async()=>snapshot),/EEXIST/)
  }finally{
    delete process.env.SIGNAL_SNAPSHOT_PATH
    fs.rmSync(dir,{recursive:true,force:true})
  }
}
test().catch(e=>{console.error(e);process.exitCode=1})

const {notify,sendTelegram}=require('../scripts/notify')
async function delivery(){
  const env={GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',
    GITHUB_RUN_ATTEMPT:'1',UAT_TELEGRAM_CHAT_ID:'123',TELEGRAM_CHAT_ID:'456'}
  const sent=[]
  const run=()=>notify(env,(...args)=>sent.push(args),async()=>'ratings')
  await run()
  assert.match(sent[0][0],/測試/)
  assert.equal(sent[0][2],'123')
  env.NOTIFY_MODE='scheduled'
  await run()
  assert.equal(sent.length,1)
  env.PREOPEN_ENABLED='true'
  await run()
  assert.equal(sent[1][0],'ratings')
  assert.equal(sent[1][2],'456')
  env.GITHUB_RUN_ATTEMPT='2'
  await run()
  assert.equal(sent.length,2)
  env.GITHUB_EVENT_NAME='schedule'
  env.GITHUB_RUN_ATTEMPT='1'
  await run()
  assert.equal(sent.length,2)
  await sendTelegram('test','123:fake','456',async(url,options)=>{
    assert.deepEqual(JSON.parse(options.body),{chat_id:'456',text:'test'})
    return {ok:true,json:async()=>({ok:true})}
  })
  await assert.rejects(sendTelegram('test','123:fake','456',async()=>({ok:false})))
}
delivery().catch(e=>{console.error(e);process.exitCode=1})

async function manual(){
  const {preview}=require('../scripts/preopen')
  const calendar=async()=>new Set(['2026-12-25'])
  const checkDate=async(time,expected)=>{
    const message=await preview(Date.parse(time+'+08:00'),calendar,async(_,pair)=>{
      assert.equal(pair.previous,expected)
      return []
    })
    assert.match(message,/【測試】/)
    assert.match(message,/強力買進 0 檔/)
  }
  await checkDate('2026-12-22T15:59','2026-12-21')
  await checkDate('2026-12-22T16:00','2026-12-22')
  await checkDate('2026-12-27T18:00','2026-12-24')
  const env={GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/main',
    NOTIFY_MODE:'check',TELEGRAM_BOT_TOKEN:'123:fake',TELEGRAM_CHAT_ID:'456'}
  const sent=[]
  const run=()=>notify(env,(...args)=>sent.push(args),assert.fail,async()=>'【測試】行情')
  await assert.rejects(run(),/正式設定/)
  env.PREOPEN_ENABLED='true'
  await run()
  assert.match(sent[0][0],/正式設定檢查/)
  assert.equal(sent[0][2],'456')
  env.NOTIFY_MODE='preview'
  await run()
  assert.equal(sent[1][0],'【測試】行情')
  await assert.rejects(notify(env,assert.fail,assert.fail,async()=>{throw Error('過期')}),/過期/)
  env.TELEGRAM_CHAT_ID=''
  await assert.rejects(run(),/正式設定/)
  env.GITHUB_REF='refs/heads/feature'
  await run()
  assert.equal(sent.length,2)
}
manual().catch(e=>{console.error(e);process.exitCode=1})

const scheduledWorkflow=readFileSync(join(__dirname,'../.github/workflows/preopen-cloudflare.yml'),'utf8')
assert.match(scheduledWorkflow,/actions: read/)
assert.match(scheduledWorkflow,/quantlens-preopen-scheduled/)
assert.match(scheduledWorkflow,/Earlier scheduled run already exists/)
assert.match(scheduledWorkflow,/NOTIFY_MODE: scheduled/)
