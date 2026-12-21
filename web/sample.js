// Synthetic weekday series for layout testing only.
const stocks = {}
for (const [j,id] of [2330,2317,2454,2308,2881].entries()) {
  const rows = stocks[id] = []
  for (let i=0; i<165; i++) {
    const day = new Date(Date.UTC(2025,0,6+i+2*Math.floor(i/5)))
    const p=Math.round(100+i+8*Math.sin(i/4+j))
    rows.push([day.toISOString().slice(0,10), p, i%7===0?200:100,p+2,p-2,200+i,170+i+j])
  }
}
