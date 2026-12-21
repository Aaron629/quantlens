const fs=require('node:fs')
const {dailySnapshot,sessionWindow}=require('../web/daily')
const {names}=require('../web/universe')
async function check(){
  const range=sessionWindow(Date.now())
  const ids=Object.keys(names)
  if(ids.length!==36) throw Error('Unexpected universe')
  const snapshot=await dailySnapshot(ids,range,'',()=>{})
  const last=Object.values(snapshot).map(rows=>rows.at(-1)[0]).sort().at(-1)
  const summary='FinMind · '+ids.length+' 檔 · 資料至 '+last+
    (last===range.end?'':' · 休市或資料尚未更新')
  console.log(summary)
  if(process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n')
}
check().catch(e=>{console.error(e.message);process.exitCode=1})
