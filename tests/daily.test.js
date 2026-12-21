const assert=require('node:assert/strict')
const {sessionWindow,dailySnapshot,alignDaily}=require('../web/daily')
const time=Date.parse('2027-01-01T08:00:00Z')
assert.equal(sessionWindow(time-1).end,'2026-12-31')
assert.equal(sessionWindow(time).end,'2027-01-01')
const rows=new Map(Array.from({length:125},(_,i)=>[String(i+100),{close:3,open:2,max:4,min:1,Trading_Volume:50}]))
const partial=new Map(rows)
partial.delete('101')
assert.throws(()=>alignDaily('a',rows,partial))
async function test(){
 const read=async id=>id==='bad'?partial:rows
 const run=(ids,last)=>dailySnapshot(ids,{},last,()=>{},read)
 assert.equal(await run(['a'],'224'),null)
 await assert.rejects(run(['a'],'225'))
 await assert.rejects(run(['a','bad'],''))
 assert.equal((await run(['a'],'')).a.length,125)
}
test().catch(e=>{console.error(e);process.exitCode=1})
