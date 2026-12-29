const universe=require('../web/universe')
const {prepare}=require('../web/market')
const {rating}=require('../web/ratings')
const {dailySnapshot,sessionWindow}=require('../web/daily')

async function holidays(year){
  const response=await fetch('https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json&date='+year+'0101',
    {signal:AbortSignal.timeout(15000)})
  if(!response.ok) throw Error('交易日曆無法讀取')
  return parseCalendar(await response.json(),year)
}
function parseCalendar(payload,year){
  const {stat,data}=payload
  if(stat!=='ok'||!Array.isArray(data)||!data.some(([day])=>day===year+'-01-01')||
    !data.some(([day])=>day.startsWith(year+'-12-'))||
    data.some(([day,name])=>!day.startsWith(year+'-')||!name)) throw Error('交易日曆不完整')
  return new Set(data.filter(([,name])=>!/(開始交易日|最後交易日)$/.test(name)).map(([day])=>day))
}
async function tradingPair(now,calendar=holidays,requireOpen=true){
  const date=new Date(now+8*3600000)
  const iso=()=>date.toISOString().slice(0,10)
  const today=iso()
  const cache=new Map()
  async function open(){
    if([0,6].includes(date.getUTCDay())) return false
    const year=date.getUTCFullYear()
    if(!cache.has(year)) cache.set(year,await calendar(year))
    return !cache.get(year).has(iso())
  }
  if(requireOpen && !await open()) return null
  for(let i=0;i<31;i++){
    date.setUTCDate(date.getUTCDate()-1)
    if(await open()) return {today,previous:iso()}
  }
  throw Error('無法確認前一交易日')
}
function signalSnapshot(result,previous,score=rating){
  const picks=[]
  for(const [id,rows] of Object.entries(result)){
    const latest=rows.at(-1), prior=rows.at(-2)
    if(latest?.[0]!==previous) throw Error('行情未更新至前一交易日')
    const [date,close,volume]=latest
    if(!Number.isFinite(close)||close<=0||!Number.isFinite(volume)||volume<0||
       !prior||!Number.isFinite(prior[1])||prior[1]<=0) throw Error('訊號基準行情異常')
    const scores={}
    for(const [key,swing] of [['short',false],['swing',true]]){
      const card=score(rows,swing)
      if(card.error||!Number.isFinite(card.score)) throw Error('評級資料不足')
      if(card.label==='強力買進') scores[key]=card.score
    }
    if(Object.keys(scores).length) picks.push({
      stock_id:id,name:universe.names[id],as_of_date:date,
      close,volume,change_pct:Math.round((close/prior[1]-1)*10000)/100,scores
    })
  }
  return {schema_version:1,strategy_version:'ratings-v1',as_of_date:previous,picks}
}
function signals(result,previous,score=rating){
  return signalSnapshot(result,previous,score).picks.map(formatPick)
}
function formatPick(pick){
  const scores=[]
  if(pick.scores.short!==undefined) scores.push('短線 '+pick.scores.short)
  if(pick.scores.swing!==undefined) scores.push('波段 '+pick.scores.swing)
  return pick.stock_id+' '+pick.name+'｜'+scores.join('、')+
    '｜收盤 '+pick.close+' 元（'+(pick.change_pct>=0?'+':'')+pick.change_pct+'%）'+
    '・量 '+Math.round(pick.volume/1000)+' 張'
}
async function scan(now,pair){
  const range={...sessionWindow(now),end:pair.previous}
  const data=await dailySnapshot(Object.keys(universe.names),range,'',()=>{})
  return signalSnapshot(prepare(data,universe).result,pair.previous)
}
module.exports={tradingPair,parseCalendar,signals,signalSnapshot,scan}

function inWindow(now){
  const local=new Date(now+8*3600000)
  return local.getUTCHours()===8 && local.getUTCMinutes()>=30
}

async function bulletin(clock=Date.now,getPair=tradingPair,getLines=scan){
  const now=clock()
  if(!inWindow(now)) return null
  const pair=await getPair(now)
  if(!pair) return null
  const found=await getLines(now,pair)
  const lines=Array.isArray(found)?found:found.picks.map(formatPick)
  const done=clock()
  if(!lines.length||!inWindow(done)||done-now>=1800000) return null
  if(!Array.isArray(found)&&process.env.SIGNAL_SNAPSHOT_PATH){
    require('node:fs').writeFileSync(process.env.SIGNAL_SNAPSHOT_PATH,
      JSON.stringify({...found,notification_date:pair.today,generated_at:new Date(done).toISOString()})+'\\n',
      {flag:'wx'})
  }
  return ['QuantLens｜'+pair.today+' 盤前強力買進 · '+lines.length+' 檔',
    '依 '+pair.previous+' 收盤評級（滿分 100）',...lines,
    '技術評級僅供研究，非下單指令。'].join('\n')
}
module.exports.bulletin=bulletin

// Use the same 16:00 Taipei cutoff as the website, including on holidays.
async function preview(now=Date.now(),calendar=holidays,getLines=scan){
  const cutoff=sessionWindow(now).end
  const afterCutoff=Date.parse(cutoff+'T00:00:00+08:00')+86400000
  const pair=await tradingPair(afterCutoff,calendar,false)
  const found=await getLines(now,pair)
  const lines=Array.isArray(found)?found:found.picks.map(formatPick)
  return ['【測試】QuantLens 正式盤前分析試跑',
    '排程開關已啟用｜依 '+pair.previous+' 收盤評級',
    '掃描 '+Object.keys(universe.names).length+' 檔，強力買進 '+lines.length+' 檔',
    ...lines,'手動試跑，非定時推播或下單指令。'].join('\n')
}
module.exports.preview=preview
