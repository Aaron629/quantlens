function analyze(rows, swing, days) {
  const missing = {hit:false, reason:'策略資料不足', checks:[]}
  const required = swing ? days : Math.max(days,5)+1
  const windowRows = rows.slice(-required)
  if (windowRows.length < required || windowRows.some(r=>!Number.isFinite(r[1]))) return missing
  const price = rows.at(-1)[1]
  if (swing) {
    const avg = n => rows.slice(-n).reduce((sum,r)=>sum+r[1],0)/n
    const fast = avg(5), slow = avg(days)
    const above = price>fast, rising = fast>slow
    return {
      hit:above && rising,
      reason:above ? (rising?'均線多頭排列':'5 日線未高於 '+days+' 日線')
                   : (rising?'收盤未站上 5 日線':'收盤與均線皆未達標'),
      checks:[
        [above, '收盤 '+price+' '+(above?'>':'≤')+' 5 日均價 '+fast.toFixed(2)],
        [rising, '5 日均價 '+fast.toFixed(2)+' '+(rising?'>':'≤')+' '+days+' 日均價 '+slow.toFixed(2)]
      ]
    }
  }
  const recent = rows.slice(-6)
  if (recent.some(r=>!Number.isFinite(r[2]) || r[2]<0)) return missing
  const base = recent.slice(0,5).reduce((sum,r)=>sum+r[2],0)/5
  if (!base) return missing
  const ratio = rows.at(-1)[2]/base
  const high = Math.max(...rows.slice(-days-1,-1).map(r=>r[1]))
  const breakout = price>high, volume = ratio>=1.2
  const shown = !volume && ratio.toFixed(2)==='1.20' ? '略低於 1.2 倍' : ratio.toFixed(2)+' 倍'
  return {
    hit:breakout && volume,
    reason:breakout ? (volume?'帶量突破':'已突破，量能未達標')
                    : (volume?'量能達標，未突破':'未突破，量能未達標'),
    checks:[
      [breakout,'收盤 '+price+' '+(breakout?'>':'≤')+' 前 '+days+' 日最高收盤 '+high],
      [volume,'量比 '+shown+'（門檻 1.2 倍）']
    ]
  }
}
if(typeof module!=='undefined') module.exports=analyze
