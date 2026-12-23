const PORTFOLIO_KEY='ql.portfolio.v1'
let portfolioTrades=[],editingTradeId=''

function portfolioStatus(message,error=false){
  $('portfolioStatus').textContent=message
  $('portfolioStatus').classList.toggle('error',error)
}
function loadPortfolio(){
  const saved=localStorage.getItem(PORTFOLIO_KEY)
  if(!saved) return []
  try{return importLedger(saved)}
  catch(error){
    portfolioStatus('裝置內的交易資料無法讀取，請先匯入有效備份。',true)
    return []
  }
}
function savePortfolio(){
  localStorage.setItem(PORTFOLIO_KEY,exportLedger(portfolioTrades))
}
function portfolioCodes(){
  return currentPositions(portfolioTrades).map(x=>x.code)
}
function portfolioMoney(value){
  return new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2}).format(value)
}
function portfolioName(position){
  return position.name||(typeof names!=='undefined'&&names[position.code])||position.code
}
function portfolioMarketPrice(code){
  if(typeof stocks==='undefined'||!stocks?.[code]||typeof dates==='undefined') return null
  const row=stocks[code].find(item=>item[0]===dates[0])
  return row&&Number.isFinite(row[1])?row[1]:null
}
function cell(row,text){
  const item=row.insertCell()
  item.textContent=text
  return item
}
function renderPortfolio(){
  const positions=currentPositions(portfolioTrades)
  $('portfolioSummary').textContent=positions.length+' 檔持有 · '+portfolioTrades.length+' 筆交易'
  const cards=$('portfolioPositions')
  cards.replaceChildren()
  if(!positions.length){
    const empty=document.createElement('p')
    empty.textContent='尚無持股，新增第一筆買進交易後會顯示在這裡。'
    cards.append(empty)
  }
  for(const position of positions){
    const article=document.createElement('article')
    const title=document.createElement('b')
    title.textContent=portfolioName(position)+' '+position.code
    const detail=document.createElement('p')
    const price=portfolioMarketPrice(position.code)
    let text='持有 '+position.quantity+' 股｜平均成本 '+portfolioMoney(position.averageCost)+
      '｜成本 '+portfolioMoney(position.costBasis)+' 元'
    if(price===null) text+='｜尚未載入行情'
    else{
      const market=price*position.quantity
      const pnl=market-position.costBasis
      text+='｜收盤 '+portfolioMoney(price)+'｜市值 '+portfolioMoney(market)+
        ' 元｜未實現 '+(pnl>=0?'+':'')+portfolioMoney(pnl)+' 元'
    }
    if(position.realizedPnl) text+='｜已實現 '+(position.realizedPnl>=0?'+':'')+
      portfolioMoney(position.realizedPnl)+' 元'
    detail.textContent=text
    article.append(title,detail)
    cards.append(article)
  }

  const body=$('tradeRows')
  body.replaceChildren()
  const sorted=[...portfolioTrades].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))
  for(const trade of sorted){
    const row=body.insertRow()
    cell(row,trade.date)
    cell(row,(trade.name||portfolioName(trade))+' '+trade.code)
    cell(row,trade.side==='buy'?'買進':'賣出')
    cell(row,trade.quantity+'')
    cell(row,portfolioMoney(trade.price))
    cell(row,portfolioMoney(trade.fee+trade.tax))
    const actions=cell(row,'')
    for(const [label,action] of [['編輯','edit'],['刪除','delete']]){
      const button=document.createElement('button')
      button.type='button'
      button.textContent=label
      button.dataset.action=action
      button.dataset.id=trade.id
      actions.append(button)
    }
  }
}
function resetTradeForm(){
  editingTradeId=''
  $('tradeForm').reset()
  $('tradeDate').value=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
  $('tradeSide').value='buy'
  $('tradeFee').value='0'
  $('tradeTax').value='0'
  $('tradeCancel').hidden=true
  $('tradeSubmit').textContent='新增交易'
}
function refreshPortfolio(message){
  try{
    savePortfolio()
    portfolioStatus(message)
    if(typeof realData!=='undefined'&&realData) render(mode)
    else renderPortfolio()
  }catch{
    portfolioStatus('交易已計算，但無法保存在目前裝置。請立即匯出備份。',true)
    renderPortfolio()
  }
}
$('tradeForm').onsubmit=event=>{
  event.preventDefault()
  const data=new FormData(event.currentTarget)
  const trade=normalizeTrade({
    id:editingTradeId||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10),
    code:data.get('code'),name:data.get('name'),side:data.get('side'),date:data.get('date'),
    quantity:data.get('quantity'),price:data.get('price'),fee:data.get('fee'),tax:data.get('tax')
  })
  try{
    const edited=Boolean(editingTradeId)
    const next=edited?portfolioTrades.map(x=>x.id===editingTradeId?trade:x):[...portfolioTrades,trade]
    portfolioTrades=validateLedger(next)
    resetTradeForm()
    refreshPortfolio(edited?'交易已更新。':'交易已新增。')
  }catch(error){portfolioStatus(error.message,true)}
}
$('tradeCancel').onclick=resetTradeForm
$('tradeRows').onclick=event=>{
  const button=event.target.closest('button[data-id]')
  if(!button)return
  const trade=portfolioTrades.find(x=>x.id===button.dataset.id)
  if(!trade)return
  if(button.dataset.action==='edit'){
    editingTradeId=trade.id
    for(const key of ['code','name','side','date','quantity','price','fee','tax'])
      $('tradeForm').elements[key].value=trade[key]
    $('tradeCancel').hidden=false
    $('tradeSubmit').textContent='儲存修改'
    $('portfolioPanel').open=true
    $('tradeCode').focus()
    return
  }
  if(!confirm('確定刪除這筆交易？'))return
  try{
    portfolioTrades=validateLedger(portfolioTrades.filter(x=>x.id!==trade.id))
    refreshPortfolio('交易已刪除。')
  }catch(error){portfolioStatus(error.message,true)}
}
$('portfolioExport').onclick=()=>{
  const blob=new Blob([exportLedger(portfolioTrades)],{type:'application/json'})
  const url=URL.createObjectURL(blob)
  const link=document.createElement('a')
  link.href=url
  link.download='quantlens-portfolio-'+new Date().toISOString().slice(0,10)+'.json'
  link.click()
  URL.revokeObjectURL(url)
  portfolioStatus('交易備份已匯出。')
}
$('portfolioImport').onchange=async event=>{
  const file=event.target.files[0]
  if(!file)return
  try{
    if(file.size>1000000) throw Error('備份檔案過大')
    const imported=importLedger(await file.text())
    if(!confirm('匯入會取代目前裝置上的交易紀錄，確定繼續？'))return
    portfolioTrades=imported
    resetTradeForm()
    refreshPortfolio('交易備份已匯入。')
  }catch(error){portfolioStatus(error.message,true)}
  finally{event.target.value=''}
}
portfolioTrades=loadPortfolio()
resetTradeForm()
renderPortfolio()
