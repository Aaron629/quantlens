let syncing=false, nextCheck=0
function statusText(message){
  $('syncState').textContent=message
}
async function syncMarket(force=false){
  if(syncing||(!force&&(document.hidden||Date.now()<nextCheck))) return
  const range=sessionWindow(Date.now())
  const previous=realData?dates[0]:''
  if(!force && previous>=range.end){
    statusText('已載入盤後資料 · 台北時間 16:00 後更新')
    return
  }
  syncing=true
  $('refresh').disabled=true
  $('file').disabled=true
  statusText('正在核對加權指數…')
  try{
    const snapshot=await dailySnapshot(Object.keys(names),range,force?'':previous,
      count=>statusText('同步盤後行情 '+count+' / 36'))
    if(snapshot){
      const selectedDay=$('day').value
      const keep=realData&&selectedDay!==dates[0]
      const model=prepare(snapshot)
      if(model.days[0]<previous) throw Error('來源資料較舊')
      loadData(snapshot,true,model)
      if(keep&&dates.includes(selectedDay)) $('day').value=selectedDay
      render(mode)
      try{localStorage.setItem('ql.market',JSON.stringify(snapshot))}
      catch{statusText('已更新，但未能儲存於裝置');return}
    }
    statusText(dates[0]===range.end?'已同步 · 每日 16:00 後檢查':
      '截至 '+dates[0]+' · 休市或資料尚未到齊，稍後再查')
    nextCheck=Math.min(Date.now()+30*60000,Date.parse(range.end+'T08:00:00Z')+86400000)
  }catch(error){
    statusText('同步未完成 · '+(realData?'保留 '+dates[0]+' 快照':'未取得行情')+'，稍後重試')
    nextCheck=Date.now()+10*60000
    console.warn('QuantLens',error.message)
  }finally{
    syncing=false
    $('refresh').disabled=false
    $('file').disabled=false
  }
}
$('refresh').onclick=()=>syncMarket(true)
document.addEventListener('visibilitychange',()=>syncMarket())
window.addEventListener('online',()=>{nextCheck=0;syncMarket()})
setInterval(()=>syncMarket(),60000)
syncMarket()
