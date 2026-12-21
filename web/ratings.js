// Rows: ISO date, close, volume, high, low, TAIEX, thematic peer close.
const grades = ['強力賣出','賣出','觀望','買進','強力買進']
const grade = score => grades[Math.min(4, Math.floor(score/20))]
const mean = xs => xs.reduce((a,b)=>a+b,0)/xs.length
const clamp = x => Math.max(0,Math.min(100,x))
const direction = x => 50+50*Math.sign(x)

function rating(rows, swing) {
  const [fast,mid,long,n,period] = swing ? [20,60,120,14,20] : [5,10,20,6,5]
  const need = Math.max(long,35)
  if(rows.length<need) return {error:'資料不足 · 需 '+need+' 日'}
  if(rows.some(([day,c,v,h,l,m,b],i)=>
    ![c,v,h,l,m,b].every(Number.isFinite) || Math.min(l,m,b)<=0 ||
    v<0 || h<c || l>c || (i && day<=rows[i-1][0]))) return {error:'資料不足 · 行情或基準缺漏'}
  const close = rows.map(r=>r[1])
  const price = close.at(-1)
  const ma = k => mean(close.slice(-k))
  const changes = close.slice(1).map((p,i)=>p-close[i])
  const vol = mean(rows.slice(-period-1,-1).map(r=>r[2]))
  if(!vol) return {error:'資料不足 · 無有效均量'}
  const ratio = rows.at(-1)[2]/vol
  const obv = rows.slice(-period).map((r,i)=>r[2]*Math.sign(changes.at(i-period)))
  const alignment = mean([price-ma(fast),ma(fast)-ma(mid),ma(mid)-ma(long)].map(direction))
  const slope = ma(fast)-mean(close.slice(-fast-5,-5))

  // Wilder directional movement and ADX(14), MACD(12,26,9), stochastic(9).
  let tr=0,plus=0,minus=0,adx=0,k=50,d=50
  let quick=close[0],slow=quick,signal=0,hist=0
  for(let i=1;i<rows.length;i++){
    const [,c,,h,l]=rows[i], prev=rows[i-1]
    const up=h-prev[3], down=prev[4]-l
    const decay=i<=14?1:13/14
    tr=decay*tr+Math.max(h-l,Math.abs(h-prev[1]),Math.abs(l-prev[1]))
    plus=decay*plus+(up>down&&up>0?up:0)
    minus=decay*minus+(down>up&&down>0?down:0)
    if(i>=14){
      const dx=100*Math.abs(plus-minus)/(plus+minus||1)
      adx=i<=27?adx+dx/14:(13*adx+dx)/14
    }
    quick+=2*(c-quick)/13
    slow+=2*(c-slow)/27
    signal+=2*(quick-slow-signal)/10
    hist=quick-slow-signal
    if(i>=8){
      const window=rows.slice(i-8,i+1)
      const low=Math.min(...window.map(r=>r[4])),high=Math.max(...window.map(r=>r[3]))
      k=(2*k+(high===low?50:100*(c-low)/(high-low)))/3
      d=(2*d+k)/3
    }
  }
  const delta=changes.slice(-n)
  const total=mean(delta.map(Math.abs))
  const rsi=total?50+50*mean(delta)/total:50
  const prior=close.slice(-period-1,-1)
  const breakout=price>Math.max(...prior)?100:price<Math.min(...prior)?0:50
  const center=ma(20)
  const sd=Math.sqrt(mean(close.slice(-20).map(p=>(p-center)**2)))
  const relative=col=>clamp(50+500*(price/close.at(-period-1)-rows.at(-1)[col]/rows.at(-period-1)[col]))
  const factors=[
    ['趨勢',[alignment,direction(slope),50+Math.sign(plus-minus)*adx/2]],
    ['動能',[rsi,direction(hist),direction(k-d)]],
    ['量能',[clamp(50+25*ratio*Math.sign(changes.at(-1))),direction(mean(obv))]],
    ['價格結構',[sd?clamp(50+25*(price-center)/sd):50,breakout]],
    ['相對強弱',[relative(5),relative(6)]]
  ]
  const weights=swing?[35,20,15,10,20]:[20,30,25,15,10]
  const parts=factors.map(([name,values],i)=>({name,value:mean(values),weight:weights[i]}))
  const score=Math.round(parts.reduce((sum,x)=>sum+x.value*x.weight/100,0))
  return {score,label:grade(score),parts,rsi,bias:100*(price/center-1),atr:100*tr/14/price}
}
if(typeof module!=='undefined') module.exports={grade,rating}

function ratingCard(rows,swing,code){
  const now=rating(rows,swing)
  if(now.error) return {title:now.error,body:'',score:-1}
  const prev=rating(rows.slice(0,-1),swing)
  const diff=now.score-prev.score
  const color=now.score>=60?'#ffa09c':now.score<40?'#80ead2':'#ffdc94'
  const peer={2330:'聯發科',2454:'台積電',2317:'廣達',2308:'光寶科',2881:'國泰金'}
  const change=prev.error?'前日資料不足':'前日 '+prev.label+' '+prev.score+' 分　'+(diff>0?'+':'')+diff+' 分'
  const flags=[now.rsi>=70?'RSI 偏高':'',now.rsi<=30?'RSI 偏低':'',Math.abs(now.bias)>=10?'偏離月線逾 10%':'',now.atr>=4?'波動偏高':''].filter(Boolean)
  return {
    score:now.score,
    title:'<b style="color:'+color+'">'+now.label+' · '+now.score+'</b>',
    body:'<p>'+change+'</p>'+now.parts.map(x=>
      '<section>'+x.name+' <small>'+x.weight+'%</small><meter min="0" max="100" value="'+x.value+'"></meter>'+Math.round(x.value)+'</section>'
    ).join('')+'<p>比較基準 · 加權指數、'+peer[code]+'（同主題單一個股）</p>'+
    '<small>RSI '+now.rsi.toFixed(1)+' · 月線乖離 '+now.bias.toFixed(1)+'% · ATR '+now.atr.toFixed(1)+'%</small>'+
    (flags.length?'<p style="color:#ffdc94">⚠ '+flags.join('、')+'</p>':'')
  }
}
