function originalStrategy(rows, swing, days) {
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

const strategies = [
  [
    ['breakout','帶量突破','突破回看天數',[5,10,20],n=>'收盤突破前 '+n+' 日最高收盤價，且成交量達前 5 日均量的 1.2 倍以上。'],
    ['rsi','RSI 超賣反彈','RSI 週期',[6,14],n=>n+' 日 RSI 從 30 以下（含）回升至 30 以上（不含）。'],
    ['kd','KD 低檔交叉','',[],()=> 'KD（9,3,3）前一日 K ≤ D 且 D ≤ 20，當日 K > D。'],
    ['macd','MACD 黃金交叉','',[],()=> 'MACD（12,26,9）前一日 DIF ≤ 訊號線，當日 DIF > 訊號線。']
  ],
  [
    ['alignment','均線多頭排列','長均線週期',[20,30],n=>'收盤價 > 5 日均價 > '+n+' 日均價'],
    ['cross','均線黃金交叉','長均線週期',[20,30],n=>'5 日均線由下往上穿越 '+n+' 日均線，前一日可相等。'],
    ['bands','布林通道突破','通道週期',[20,30],n=>'收盤由上軌內或線上突破上軌（'+n+' 日均價加 2 倍標準差）。'],
    ['pullback','趨勢回檔','長均線週期',[20,30],n=>'5 日均線高於 '+n+' 日均線，收盤從 5 日線下方或線上重新站上。']
  ]
]

function analyze(rows,swing,n,id=strategies[+swing][0][0]){
  const missing={hit:false,reason:'策略資料不足',checks:[]}
  const spec=strategies[+swing].find(item=>item[0]===id)
  if(!spec || (spec[3].length && !spec[3].includes(n))) return missing
  if(id==='breakout'||id==='alignment') return originalStrategy(rows,swing,n)
  const need=({kd:10,macd:35,rsi:n+2})[id] || n+1
  if(rows.length<need) return missing
  const data=rows.slice(id==='kd'||id==='macd'?0:-need)
  const prices=data.map(r=>r[1])
  if(prices.some(x=>!Number.isFinite(x)||x<=0)) return missing
  const checks=[]
  const check=(label,a,b,above=true)=>{
    const ok=above?a>b:a<=b
    checks.push([ok,label+' '+a.toFixed(3)+(a>b?' > ':' ≤ ')+b.toFixed(3)])
  }
  if(id==='kd'||id==='macd'){
    const kd=id==='kd'
    let fast=prices[0],slow=fast,x=kd?50:0,y=x
    if(kd && data.some(([,c,,h,l])=>![h,l].every(Number.isFinite)||l<=0||l>c||h<c)) return missing
    for(let i=kd?8:1;i<prices.length;i++){
      if(i===prices.length-1){
        check(kd?'前日 K 與 D':'前日 DIF 與訊號線',x,y,false)
        if(kd) check('前日 D 與低檔門檻',y,20,false)
      }
      if(kd){
        const window=data.slice(i-8,i+1)
        const low=Math.min(...window.map(r=>r[4])),high=Math.max(...window.map(r=>r[3]))
        x=(2*x+(high===low?50:100*(prices[i]-low)/(high-low)))/3
        y=(2*y+x)/3
      }else{
        fast+=2*(prices[i]-fast)/13
        slow+=2*(prices[i]-slow)/27
        x=fast-slow
        y+=2*(x-y)/10
      }
    }
    check(kd?'當日 K 與 D':'當日 DIF 與訊號線',x,y)
  }else{
    for(const previous of [true,false]){
      const p=previous?prices.slice(0,-1):prices
      const day=previous?'前日':'當日'
      const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length
      const window=p.slice(-n),center=avg(window),fast=avg(p.slice(-5))
      if(id==='rsi'){
        const changes=window.map((v,i)=>v-p[i])
        const total=changes.reduce((sum,v)=>sum+Math.abs(v),0)
        check(day+' RSI 與門檻',total?100*changes.reduce((sum,v)=>sum+Math.max(v,0),0)/total:50,30,!previous)
      }else if(id==='bands'){
        const upper=center+2*Math.sqrt(avg(window.map(v=>(v-center)**2)))
        check(day+'收盤與上軌',p.at(-1),upper,!previous)
      }else if(id==='cross'){
        check(day+' MA5 與 MA'+n,fast,center,!previous)
      }else{
        check(day+'收盤與 MA5',p.at(-1),fast,!previous)
        if(!previous) check('當日 MA5 與 MA'+n,fast,center)
      }
    }
  }
  const hit=checks.every(([ok])=>ok)
  return {hit,reason:hit?spec[1]:checks.find(([ok])=>!ok)[1]+'（未達標）',checks}
}

if(typeof module!=='undefined') module.exports=analyze
