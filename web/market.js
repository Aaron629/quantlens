function prepare(data, universe={names,groups,sectorOf}){
  const {names:stocksById,groups:themes,sectorOf:themeById}=universe
  const result={}
  for(const code of Object.keys(stocksById)){
    const rows=data[code]
    if(!Array.isArray(rows)||rows.length<31||rows.length>366) throw Error('筆數異常')
    result[code]=rows.map((r,i)=>{
      if(!Array.isArray(r)||r.length!==6) throw Error('欄位異常')
      const [day,c,v,h,l,m]=r
      if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||
         (i && day<=rows[i-1][0])||![c,v,h,l,m].every(Number.isFinite)||
         l<=0||l>c||h<c||m<=0||v<0) throw Error('行情異常')
      return [...r,1]
    })
  }
  // Daily equal-weight return of the other tradable names, excluding self.
  const days=[...new Set(Object.values(result).flat().map(r=>r[0]))].sort()
  const byDay={}
  for(const [code,rows] of Object.entries(result)){
    byDay[code]=new Map(rows.map(r=>[r[0],r]))
  }
  for(const code of Object.keys(result)){
    const peers=Object.keys(themes[themeById[code]]).filter(id=>id!==code)
    let index=100
    days.forEach((day,i)=>{
      const returns=[]
      for(const id of peers){
        const prev=byDay[id].get(days[i-1]),now=byDay[id].get(day)
        if(prev&&now) returns.push(now[1]/prev[1])
      }
      if(i&&!returns.length) throw Error('缺少板塊資料')
      if(i) index*=returns.reduce((sum,r)=>sum+r,0)/returns.length
      const row=byDay[code].get(day)
      if(row) row[6]=index
    })
  }
  return {result,days:days.slice(30).reverse()}
}
if(typeof module!=='undefined') module.exports={prepare}
