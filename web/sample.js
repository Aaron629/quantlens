// Synthetic weekday series for layout testing only.
const sample = {}
for (const [j,id] of Object.keys(names).entries()) {
  const rows = sample[id] = []
  for (let i=0; i<165; i++) {
    const day = new Date(Date.UTC(2025,0,6+i+2*Math.floor(i/5)))
    const p=Math.round(100+i+8*Math.sin(i/4+j))
    rows.push([day.toISOString().slice(0,10), p, i%7===0?200:100,p+2,p-2,200+i])
  }
}
