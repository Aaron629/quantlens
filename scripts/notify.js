const {bulletin,preview}=require('./preopen')

async function sendTelegram(text,token,chat,request=fetch){
  if(!/^\d+:[\w-]+$/.test(token||'')||!/^\d+$/.test(chat||'')) throw Error('請確認 Telegram Bot Token 與私人 Chat ID')
  const response=await request('https://api.telegram.org/bot'+token+'/sendMessage',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text})
  })
  if(!response.ok||!(await response.json()).ok) throw Error('Telegram 拒絕通知')
}
async function notify(env,send=sendTelegram,build=bulletin,trial=preview,clock=Date.now){
  if(env.GITHUB_REF!=='refs/heads/main'||env.GITHUB_EVENT_NAME!=='workflow_dispatch') return
  const mode=env.NOTIFY_MODE||'uat'
  if(mode==='scheduled'){
    if(env.GITHUB_RUN_ATTEMPT!=='1'||env.PREOPEN_ENABLED!=='true') return
    const text=await build()
    if(text) await send(text,env.TELEGRAM_BOT_TOKEN,env.TELEGRAM_CHAT_ID)
    else console.log('休市、非通知時段或無符合標的，略過通知。')
    return
  }
  if(mode==='scheduled-test'){
    if(env.GITHUB_RUN_ATTEMPT!=='1') return
    const now=clock()
    if(now<Date.parse('2026-12-24T09:45:00Z')||now>=Date.parse('2026-12-24T10:15:00Z'))
      throw Error('限時排程驗收已過期')
  }
  if(mode==='check'||mode==='preview'||mode==='scheduled-test'){
    const missing=['TELEGRAM_BOT_TOKEN','TELEGRAM_CHAT_ID'].filter(key=>!env[key])
    if(env.PREOPEN_ENABLED!=='true') missing.push('PREOPEN_ENABLED=true')
    if(missing.length){
      if(require.main===module) console.error('請檢查正式設定：'+missing.join('、'))
      throw Error('正式設定不完整')
    }
    const text=mode==='check'
      ? '【測試】QuantLens 正式設定檢查｜排程開關已啟用，正式 Telegram 通道可用。此訊息由手動測試發送。'
      : mode==='scheduled-test'
        ? (await trial()).replace('手動試跑，非定時推播或下單指令。','Cloudflare 自動排程驗收，非正式盤前推播或下單指令。')
        : await trial()
    await send(text,env.TELEGRAM_BOT_TOKEN,env.TELEGRAM_CHAT_ID)
    if(require.main===module) console.log('正式排程開關已啟用，Telegram 已接受測試訊息。')
    return
  }
  if(mode!=='uat') throw Error('未知測試模式')
  await send('🔔 QuantLens 手機通知測試成功！這是測試訊息，不含市場訊號。',
    env.UAT_TELEGRAM_BOT_TOKEN,env.UAT_TELEGRAM_CHAT_ID)
}
if(require.main===module) notify(process.env).catch(()=>{
  console.error('盤前通知失敗，請檢查行情、交易日曆和 Telegram 設定。為避免重複通知，排程不自動重送。')
  process.exitCode=1
})
module.exports={notify,sendTelegram}
