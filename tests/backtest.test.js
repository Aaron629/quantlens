const assert=require('node:assert/strict')
const {backtest,performanceStats}=require('../web/backtest')
const analyze=require('../web/strategy')
const rows=Array.from({length:42},(_,i)=>[String(i).padStart(2,'0'),100,100,101,99,200])
rows[35][1]=110
rows[36][1]=88
rows[37][1]=121
const options={end:'37',span:0,hold:2,fee:0,tax:0,slip:0}
const rules=[{id:'breakout',mode:0,n:5}]
const hit=history=>({hit:history.length===35})
function run(settings={},signal=hit,entries=[['A',rows]]){
  return backtest(entries,{...options,...settings},rules,signal)
}
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y)
const first=run()
const result=first.results[0]
assert.equal(result.trades[0].signal,'34')
assert.equal(result.trades[0].entry,'35')
assert.equal(result.trades[0].exit,'37')
near(result.net,0.1)
near(result.drawdown,0.2)
near(first.equal.at(-1),1.21)
assert.equal(result.winRate,1)
rows[38][1]=9999
assert.deepEqual(run(),first)
near(run({fee:.01,tax:.03,slip:.02}).results[0].net,
  121*.98*.96/(110*1.02*1.01)-1)
const open=run({end:'36'}).results[0]
near(open.net,-.2)
assert.equal(open.winRate,null)
assert.equal(open.trades[0].exit,null)
rows[35][2]=0
assert.equal(run().results[0].trades[0].entry,'36')
rows[35][2]=100
const flat=rows.map(r=>[r[0],100,100,101,99,200])
near(run({},h=>({hit:h.length===36&&h.at(-1)[1]===110}),[['A',rows],['B',flat]]).results[0].net,(121/88-1)/2)
assert.throws(()=>run({},hit,[['A',rows],['B',flat.slice(1)]]),/不一致/)
assert.throws(()=>run({end:'35'}),/37/)
assert.equal(run({},analyze).results[0].trades.length,0)
assert.equal(performanceStats([1,1,1]).sharpe,null)
assert.equal(run({},()=>({hit:true})).results[0].trades.length,1)
assert.equal(run({span:2}).days[0],'35')
rows[37][2]=0
assert.equal(run().results[0].closed,0)
assert.equal(run({end:'38'}).results[0].trades[0].exit,'38')
rows[37][2]=100
assert.equal(run({},h=>({hit:h.length===38})).results[0].trades.length,0)
assert.throws(()=>run({tax:-1}),/成本/)
const breakout=flat.map(r=>r.slice())
breakout[34]=['34',110,150,111,99,200]
const actual=run({},analyze,[['A',breakout]]).results[0]
assert.equal(actual.trades[0].signal,'34')
assert.equal(actual.trades[0].entry,'35')
assert.equal(actual.closed,1)
near(actual.net,0)
near(actual.turnover,2)
assert.equal(actual.winRate,0)
