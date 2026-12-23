const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {normalizeTrade,validateLedger,calculatePositions,currentPositions,exportLedger,importLedger}=
  require('../web/portfolio')

const buy1={id:'1',code:'0050',name:'測試ETF',side:'buy',date:'2026-10-01',
  quantity:100,price:50,fee:10,tax:0}
const buy2={id:'2',code:'0050',name:'測試ETF',side:'buy',date:'2026-10-02',
  quantity:50,price:60,fee:5,tax:0}
const sell={id:'3',code:'0050',name:'測試ETF',side:'sell',date:'2026-10-03',
  quantity:50,price:70,fee:5,tax:10}
assert.equal(normalizeTrade(buy1).code,'0050')
const position=calculatePositions([sell,buy2,buy1])['0050']
assert.equal(position.quantity,100)
assert.ok(Math.abs(position.averageCost-8015/150)<1e-9)
assert.ok(Math.abs(position.costBasis-8015/150*100)<1e-9)
assert.ok(Math.abs(position.realizedPnl-(3500-15-8015/150*50))<1e-9)
assert.equal(currentPositions([buy1,{...sell,quantity:100}]).length,0)
assert.throws(()=>validateLedger([buy1,{...sell,quantity:101}]),/超過當時持股/)
assert.throws(()=>validateLedger([buy1,{...buy1}]),/不可重複/)
assert.throws(()=>normalizeTrade({...buy1,code:50}),/4 至 6 位/)
assert.throws(()=>normalizeTrade({...buy1,quantity:0}),/股數/)
assert.throws(()=>normalizeTrade({...buy1,date:'2026-02-31'}),/日期/)
const sameDaySell={...sell,id:'same-sell',date:'2026-10-01',quantity:100}
assert.equal(calculatePositions([buy1,sameDaySell])['0050'].quantity,0)
assert.throws(()=>calculatePositions([sameDaySell,buy1]),/超過當時持股/)
const backup=exportLedger([buy1,buy2,sell],'2026-12-23T00:00:00.000Z')
assert.deepEqual(importLedger(backup),[buy1,buy2,sell])
assert.throws(()=>importLedger('{"version":2,"trades":[]}'),/版本/)
assert.throws(()=>importLedger('not-json'),/JSON/)

const html=readFileSync(join(__dirname,'../web/index.html'),'utf8')
assert.match(html,/id="portfolioPanel"/)
assert.match(html,/value="__portfolio__">實際持有/)
assert.match(html,/src="portfolio\.js"/)
assert.match(html,/src="portfolio-ui\.js"/)
console.log('Portfolio ledger tests passed')
