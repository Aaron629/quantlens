const percent=value=>value===null?'—':(100*value).toFixed(2)+'%'
const btForm=$('btForm')
function clearBacktest(){
  $('btReport').replaceChildren()
  $('btStatus').textContent=''
}
btForm.oninput=clearBacktest
btForm.onsubmit=event=>{
  event.preventDefault()
  clearBacktest()
  if(!realData) return
  const settings={end:$('day').value}
  for(const [key,value] of new FormData(btForm))
    settings[key]=Number(value)/(['fee','tax','slip'].includes(key)?100:1)
  const rules=strategies.flatMap((group,mode)=>group.map(([id,name,,periods],index)=>{
    const saved=Number(prefs[id]??(index===0?prefs[mode]:null))
    const n=periods.includes(saved)?saved:periods[0]||0
    return {id,name,mode,n}
  }))
  const entries=selected()
  let report
  try{report=backtest(entries,settings,rules,analyze)}
  catch(error){$('btStatus').textContent=error.message;return}
  const {days,market,equal,results}=report
  $('btStatus').textContent=days[0]+' 至 '+days.at(-1)+' · '+(days.length-1)+' 個交易日區間 · '+entries.length+' 檔'
  const label=r=>(r.mode?'波段':'短線')+' · '+r.name+(r.n?' '+r.n+' 日':'')
  const benchmarks='大盤 '+percent(market.at(-1)-1)+'　等權買進持有 '+percent(equal.at(-1)-1)
  $('btReport').innerHTML='<p>'+benchmarks+'（未扣成本）</p>'+
    '<p>點選策略查看每日淨值走勢與交易紀錄。勝率只計平倉，回撤以跌幅表示。</p>'+
    '<div class="scroll"><table><thead><tr><th>策略</th><th>淨報酬</th><th>最大回撤</th><th>勝率</th><th>平倉</th><th>持倉</th><th>年化</th><th>夏普</th><th>週轉率</th></tr></thead><tbody>'+
    results.map(r=>'<tr><td><button data-rule="'+r.id+'">'+label(r)+'</button></td>'+
      [percent(r.net),percent(r.drawdown),percent(r.winRate),r.closed,r.trades.length-r.closed,
       percent(r.annual),r.sharpe===null?'—':r.sharpe.toFixed(2),percent(r.turnover)]
      .map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div><div id="btDetail"></div>'
  const buttons=$('btReport').querySelectorAll('button')
  function show(r){
    for(const b of buttons) b.setAttribute('aria-pressed',b.dataset.rule===r.id)
    const lines=[r.values,market,equal]
    const min=Math.min(...lines.flat()),max=Math.max(...lines.flat())
    const colors=['#80ead2','#f5c375','#a3baff']
    const chart=lines.map((values,i)=>{
      const points=values.map((v,j)=>[j*600/(days.length-1),140-136*(v-min)/(max-min||1)].join(',')).join(' ')
      return '<polyline fill="none" stroke="'+colors[i]+'" stroke-width="2" points="'+points+'"/>'
    }).reverse().join('')
    $('btDetail').innerHTML='<h3>'+label(r)+'</h3><p>淨值 '+min.toFixed(3)+' – '+max.toFixed(3)+'　'+
      ['策略','大盤','等權'].map((x,i)=>'<span style="color:'+colors[i]+'">━ '+x+'</span>').join('　')+'</p>'+
      '<svg role="img" aria-label="策略、大盤與等權淨值走勢" viewBox="-1 0 602 144">'+chart+'</svg>'+
      '<section><small>'+days[0]+'</small><small>'+days.at(-1)+'</small></section>'+
      (r.trades.length?'<p>成交價含滑價。持倉按期末收盤估值，未扣未來賣出成本。</p>'+
      '<div class="scroll"><table><thead><tr><th>個股</th><th>訊號日</th><th>買進日</th><th>買價</th><th>賣出日</th><th>賣價</th><th>報酬</th></tr></thead><tbody>'+
      r.trades.map(t=>'<tr>'+[names[t.code]+' '+t.code,t.signal,t.entry,t.buy.toFixed(3),t.exit||'持倉中',t.exit?t.sell.toFixed(3):'—',percent(t.gain)]
        .map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>這段期間沒有成交。</p>')
  }
  buttons.forEach((button,i)=>button.onclick=()=>show(results[i]))
  show(results.find(r=>r.id===$('strategy').value))
}
