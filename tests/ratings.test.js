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
