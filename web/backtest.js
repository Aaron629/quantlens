// Each security has a separate, initially equal allocation. No transfers between them.
function performanceStats(values) {
  const days=values.length-1
  const returns=values.slice(1).map((v,i)=>v/values[i]-1)
  const average=returns.reduce((a,b)=>a+b,0)/days
  const variance=returns.reduce((sum,r)=>sum+(r-average)**2,0)/(days-1)
  let peak=values[0], drawdown=0
  for(const v of values){
    peak=Math.max(peak,v)
    drawdown=Math.max(drawdown,1-v/peak)
  }
  const growth=values.at(-1)/values[0]
  return {net:growth-1,annual:growth**(252/days)-1,drawdown,
    sharpe:variance>0?average*Math.sqrt(252/variance):null}
}

function backtest(entries,{end,span,hold,fee,tax,slip},rules,signal){
  if(!entries.length || !Number.isInteger(hold)||hold<1 || !Number.isInteger(span)||span<0 ||
    [fee,tax,slip].some(x=>!Number.isFinite(x)||x<0||x>0.1))
    throw Error('請確認持有天數及成本設定。')
  const series=entries.map(([code,rows])=>[code,rows.filter(r=>r[0]<=end)])
  const base=series[0][1]
  const last=base.length-1
  // All strategies can use 35 observations before the first order.
  const start=Math.max(34,span?last-span:0)
  if(last-start<2) throw Error('至少需要 37 筆日線，請選擇較晚的回看交易日。')
  if(base[last][0]!==end || series.some(([,rows])=>rows.length!==base.length ||
    rows.some((r,i)=>r[0]!==base[i][0] || r[5]!==base[i][5])))
    throw Error('行情日期或大盤基準不一致，請重新同步行情。')
  const size=series.length
  const days=base.slice(start).map(r=>r[0])
  const market=base.slice(start).map(r=>r[5]/base[start][5])
  const equal=days.map((_,i)=>series.reduce((sum,[,rows])=>
    sum+rows[start+i][1]/rows[start][1],0)/size)

  function simulate({id,name,mode,n}){
    const values=days.map(()=>0),trades=[]
    let turnover=0,wins=0,closed=0
    for(const [code,rows] of series){
      let cash=1/size,position=null,pending=null
      for(let i=start;i<=last;i++){
        const [date,close,volume]=rows[i]
        if(volume>0 && position && i>=position.due){
          const price=close*(1-slip)
          const gross=position.units*price
          cash=gross*(1-fee-tax)
          turnover+=gross
          const gain=cash/position.cost-1
          trades.push({...position,exit:date,sell:price,gain})
          closed++
          if(gain>0) wins++
          position=null
        }else if(volume>0 && pending){
          const buy=close*(1+slip)
          const units=cash/(buy*(1+fee))
          position={code,signal:pending,entry:date,buy,cost:cash,units,due:i+hold}
          turnover+=units*buy
          cash=0
          pending=null
        }
        values[i-start]+=position?position.units*close:cash
        if(!position && !pending && i<last && signal(rows.slice(0,i+1),mode,n,id).hit)
          pending=date
      }
      if(position) trades.push({...position,exit:null,gain:position.units*rows[last][1]/position.cost-1})
    }
    trades.sort((a,b)=>b.entry.localeCompare(a.entry))
    const avgAssets=values.reduce((a,b)=>a+b,0)/values.length
    return {id,name,mode,n,trades,values,closed,winRate:closed?wins/closed:null,
      turnover:turnover/avgAssets,...performanceStats(values)}
  }
  return {days,market,equal,results:rules.map(simulate)}
}
if(typeof module!=='undefined') module.exports={backtest,performanceStats}
