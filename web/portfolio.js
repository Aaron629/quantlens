const PORTFOLIO_VERSION=1

function tradeNumber(value,label,{integer=false,positive=false}={}){
  const number=Number(value)
  if(!Number.isFinite(number)||(integer&&!Number.isInteger(number))||(positive?number<=0:number<0))
    throw Error(label+'格式不正確')
  return number
}
function normalizeTrade(raw){
  if(!raw||typeof raw!=='object') throw Error('交易紀錄格式不正確')
  const id=String(raw.id||'').trim()
  const code=String(raw.code||'').trim()
  const name=String(raw.name||'').trim()
  const side=String(raw.side||'')
  const date=String(raw.date||'')
  if(!id||id.length>80) throw Error('交易識別碼格式不正確')
  if(!/^\d{4,6}$/.test(code)) throw Error('股票代碼需為 4 至 6 位數字')
  if(name.length>30) throw Error('股票名稱過長')
  if(!['buy','sell'].includes(side)) throw Error('交易類型格式不正確')
  const parsedDate=new Date(date+'T00:00:00Z')
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(parsedDate.valueOf())||
    parsedDate.toISOString().slice(0,10)!==date) throw Error('成交日期格式不正確')
  return {id,code,name,side,date,
    quantity:tradeNumber(raw.quantity,'股數',{integer:true,positive:true}),
    price:tradeNumber(raw.price,'成交價格',{positive:true}),
    fee:tradeNumber(raw.fee??0,'手續費'),
    tax:tradeNumber(raw.tax??0,'交易稅')}
}
function validateLedger(rows){
  if(!Array.isArray(rows)) throw Error('交易資料必須是陣列')
  const trades=rows.map(normalizeTrade)
  if(new Set(trades.map(x=>x.id)).size!==trades.length) throw Error('交易識別碼不可重複')
  calculatePositions(trades)
  return trades
}
function calculatePositions(rows){
  const trades=rows.map(normalizeTrade).sort((a,b)=>a.date.localeCompare(b.date))
  const result={}
  for(const trade of trades){
    const position=result[trade.code]??{code:trade.code,name:trade.name,quantity:0,
      averageCost:0,costBasis:0,realizedPnl:0,lastTradeDate:''}
    if(trade.name) position.name=trade.name
    if(trade.side==='buy'){
      position.costBasis+=trade.quantity*trade.price+trade.fee+trade.tax
      position.quantity+=trade.quantity
      position.averageCost=position.costBasis/position.quantity
    }else{
      if(trade.quantity>position.quantity) throw Error(trade.code+' 賣出股數超過當時持股')
      const basis=position.averageCost*trade.quantity
      position.realizedPnl+=trade.quantity*trade.price-trade.fee-trade.tax-basis
      position.quantity-=trade.quantity
      position.costBasis-=basis
      if(position.quantity===0){
        position.averageCost=0
        position.costBasis=0
      }
    }
    position.lastTradeDate=trade.date
    result[trade.code]=position
  }
  return result
}
function currentPositions(rows){
  return Object.values(calculatePositions(rows)).filter(x=>x.quantity>0)
    .sort((a,b)=>a.code.localeCompare(b.code))
}
function exportLedger(rows,now=new Date().toISOString()){
  return JSON.stringify({version:PORTFOLIO_VERSION,exportedAt:now,trades:validateLedger(rows)},null,2)
}
function importLedger(text){
  let payload
  try{payload=JSON.parse(text)}catch{throw Error('備份不是有效的 JSON')}
  if(payload?.version!==PORTFOLIO_VERSION) throw Error('不支援的交易備份版本')
  return validateLedger(payload.trades)
}
if(typeof module!=='undefined') module.exports={
  PORTFOLIO_VERSION,normalizeTrade,validateLedger,calculatePositions,currentPositions,exportLedger,importLedger
}
