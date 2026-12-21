// A fixed UTC+8 clock avoids the phone's local time zone. Skip today's partial bar.
function sessionWindow(now) {
  const taipei=new Date(now+8*3600000)
  if(taipei.getUTCHours()<16) taipei.setUTCDate(taipei.getUTCDate()-1)
  const end=taipei.toISOString().slice(0,10)
  taipei.setUTCDate(taipei.getUTCDate()-365)
  return {start:taipei.toISOString().slice(0,10),end}
}

async function candles(id,range) {
  const params=new URLSearchParams({dataset:'TaiwanStockPrice',data_id:id,
    start_date:range.start,end_date:range.end})
  const response=await fetch('https://api.finmindtrade.com/api/v4/data?'+params,
    {credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(25000)})
  if(!response.ok) throw Error(id+' HTTP '+response.status)
  const payload=await response.json()
  if(payload.status!==200||!Array.isArray(payload.data)||!payload.data.length)
    throw Error(id+' 無行情')
  const rows=new Map()
  for(const row of payload.data){
    const day=row.date
    if(row.stock_id!==id||typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||
       day<range.start||day>range.end||rows.has(day)) throw Error(id+' 日期異常')
    rows.set(day,row)
  }
  return rows
}

function alignDaily(id,index,quotes){
  if(quotes.size!==index.size) throw Error(id+' 日曆不完整')
  const rows=[]
  for(const day of [...index.keys()].sort()){
    const row=quotes.get(day)
    if(!row) throw Error(id+' 缺少交易日')
    const {close:c,Trading_Volume:v,max:h,min:l,open:o}=row
    const m=index.get(day).close
    if([c,v,h,l,o].every(x=>x===0)) continue
    if(![c,v,h,l,o,m].every(Number.isFinite)||l<=0||l>Math.min(c,o)||
       h<Math.max(c,o)||v<0||m<=0) throw Error(id+' 行情異常')
    rows.push([day,c,v,h,l,m])
  }
  if(rows.length<120) throw Error(id+' 歷史不足')
  return rows
}

async function dailySnapshot(ids,range,previous,progress,read=candles){
  const index=await read('TAIEX',range)
  const last=[...index.keys()].sort().at(-1)
  if(!last||last<previous) throw Error('指數尚未更新')
  if(last===previous) return null
  const result={}
  for(let i=0;i<ids.length;i+=3){
    await Promise.all(ids.slice(i,i+3).map(async id=>{
      result[id]=alignDaily(id,index,await read(id,range))
    }))
    progress(Object.keys(result).length)
  }
  if(!Object.values(result).some(rows=>rows.at(-1)[0]===last)) throw Error('缺少最新收盤')
  return result
}
if(typeof module!=='undefined') module.exports={sessionWindow,dailySnapshot,alignDaily}
