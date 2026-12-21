const assert=require('node:assert/strict')
const {grade,rating}=require('../web/ratings')
assert.deepEqual([0,19,20,39,40,59,60,79,80,100].map(grade),
 ['強力賣出','強力賣出','賣出','賣出','觀望','觀望','買進','買進','強力買進','強力買進'])
function series(sign){
 return Array.from({length:130},(_,i)=>{
  const c=200+i*sign
  return [String(i).padStart(3,'0'),c,100,c+1,c-1,200,200]
 })
}
for(const mode of [0,1]){
 const down=series(-1)
 assert.equal(rating(series(0),mode).score,50)
 assert.equal(rating(series(1),mode).label,'強力買進')
 assert.equal(rating(down,mode).label,'強力賣出')
 const initial=rating(down,mode).parts[2].value
 down.at(-1)[2]=300
 assert.ok(rating(down,mode).parts[2].value<initial)
 assert.ok(rating(down.slice(0,mode?119:34),mode).error)
 down[0][6]=null
 assert.ok(rating(down,mode).error)
}

const analyze=require('../web/strategy')
function short(price,volume){
  const rows=Array.from({length:5},()=>['',100,100])
  return analyze([...rows,['',price,volume]],false,5)
}
assert.equal(short(101,120).hit,true)
assert.equal(short(100,120).reason,'量能達標，未突破')
assert.equal(short(101,87).reason,'已突破，量能未達標')
assert.equal(short(99,92).reason,'未突破，量能未達標')
assert.equal(analyze([],false,5).hit,false)
for(const trend of [-1,0,1]){
  const result=analyze(series(trend),true,20)
  assert.equal(result.hit,trend===1)
  assert.equal(result.checks.every(([ok])=>ok),result.hit)
}

const fs=require('node:fs')
const vm=require('node:vm')
const context=vm.createContext({mean:xs=>xs.reduce((x,y)=>x+y)/xs.length})
for(const name of ['universe','market','sample']){
  vm.runInContext(fs.readFileSync('web/'+name+'.js','utf8'),context)
}
const model=vm.runInContext('prepare(sample)',context)
assert.equal(Object.keys(model.result).length,36)
const peer=model.result[2330][1][6]
vm.runInContext('sample[2330][1][1]+=0.5',context)
assert.equal(vm.runInContext('prepare(sample).result[2330][1][6]',context),peer)
assert.throws(()=>vm.runInContext('prepare({})',context))

for(const [id,swing,n,prices] of [
 ['rsi',0,6,[110,109,108,107,106,105,104,110]],
 ['kd',0,0,[...Array(20).fill(100),110]],
 ['macd',0,0,[...Array(34).fill(100),110]],
 ['cross',1,20,[...Array(20).fill(100),110]],
 ['bands',1,20,[...Array(20).fill(100),110]],
 ['pullback',1,20,[...Array(15).fill(90),...Array(5).fill(100),110]]
]){
 const rows=prices.map((c,i)=>[i,c,100,110,100])
 const test=()=>analyze(rows,swing,n,id)
 assert.equal(test().hit,true,id)
 assert.equal(analyze(rows.slice(-5),swing,n,id).checks.length,0)
 rows.push([prices.length,110,100,110,100])
 assert.equal(test().hit,false,id)
 rows.at(-1)[1]=null
 assert.equal(test().checks.length,0)
}
