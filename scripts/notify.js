const {bulletin}=require('./preopen')

async function sendTelegram(text,token,chat,request=fetch){
  if(!/^\d+:[\w-]+$/.test(token||'')||!/^\d+$/.test(chat||'')) throw Error('請確認 Telegram Bot Token 與私人 Chat ID')
  const response=await request('https://api.telegram.org/bot'+token+'/sendMessage',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text})
  })
  if(!response.ok||!(await response.json()).ok) throw Error('Telegram 拒絕通知')
}
async function notify(env,send=sendTelegram,build=bulletin){
  if(env.GITHUB_REF!=='refs/heads/main') return
  if(env.GITHUB_EVENT_NAME==='workflow_dispatch'){
    await send('🔔 QuantLens 手機通知測試成功！這是測試訊息，不含市場訊號。',
      env.UAT_TELEGRAM_BOT_TOKEN,env.UAT_TELEGRAM_CHAT_ID)
    return
  }
  if(env.GITHUB_EVENT_NAME!=='schedule'||env.GITHUB_RUN_ATTEMPT!=='1'||env.PREOPEN_ENABLED!=='true') return
  const text=await build()
  if(text) await send(text,env.TELEGRAM_BOT_TOKEN,env.TELEGRAM_CHAT_ID)
  else console.log('休市、非通知時段或無符合標的，略過通知。')
}
if(require.main===module) notify(process.env).catch(()=>{
  console.error('盤前通知失敗，請檢查行情、交易日曆和 Telegram 設定。為避免重複通知，排程不自動重送。')
  process.exitCode=1
})
module.exports={notify,sendTelegram}
