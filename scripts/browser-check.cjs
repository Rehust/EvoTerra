// Run against a local preview with Playwright installed outside the app.
// The new browser context owns all checkpoint data used in this test.
const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')

async function check(page) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(30000)
  await page.addInitScript(() => {
    window.events = {}
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args)
        this.addEventListener('message', ({ data }) => { window.events[data.type] = data })
      }
    }
  })
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const wait = (fn, arg) => page.waitForFunction(fn, arg)
  const tick = () => page.evaluate(() => window.events.SNAPSHOT.tick)
  const canvas = page.locator('.viewport canvas')
  const notice = prefix => wait(text => document.querySelector('.notice')?.textContent.startsWith(text), prefix)
  const save = async () => {
    await page.evaluate(() => { delete window.events.SAVED })
    await click('Save')
    await wait(() => !!window.events.SAVED)
    await notice('Saved')
    return page.evaluate(() => window.events.SAVED.data)
  }
  const load = async () => {
    await page.evaluate(() => { delete window.events.LOADED })
    await click('Load')
    await wait(() => !!window.events.LOADED)
    await notice('Loaded')
  }
  const replace = data => page.evaluate(data => new Promise((resolve, reject) => {
    const req = indexedDB.open('evoterra')
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction('worlds', 'readwrite')
      tx.objectStore('worlds').put(data, 'checkpoint')
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onabort = () => reject(tx.error)
    }
    req.onerror = () => reject(req.error)
  }), data)
  const url = new URL(process.env.PREVIEW_URL ?? 'http://127.0.0.1:4173')
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname))
  await page.goto(url.href)
  await canvas.waitFor()
  await wait(() => window.events.SNAPSHOT?.creatures.length === 100)
  await click('Load')
  await notice('No world')
  const baseline = await save()
  for (const name of ['Grid', 'Temperature', 'Moisture', 'Elevation', 'Sense radii', 'Food heat']) {
    const before = await button(name).getAttribute('aria-pressed')
    await click(name)
    assert.notEqual(await button(name).getAttribute('aria-pressed'), before)
    await click(name)
  }
  assert.equal(await save(), baseline)
  const point = async ({x,y}) => {
    const box = await canvas.boundingBox()
    const {width,height} = await page.evaluate(() => window.events.WORLD.bounds)
    const scale = Math.min(1, 0.95 * Math.min(box.width / width, box.height / height))
    return [box.x + box.width/2 + (x-width/2)*scale, box.y + box.height/2 + (y-height/2)*scale]
  }
  const pick = async creature => {
    await page.mouse.click(...await point(creature))
    await page.getByText('Creature #' + creature.id, {exact:true}).waitFor()
  }
  const counts = await page.evaluate(() => {
    const totals = Array(6).fill(0)
    for (const id of window.events.WORLD.terrain.biomes) totals[id]++
    return totals
  })
  assert.deepEqual((await page.locator('.terrain__chip').allInnerTexts()).slice(0,6)
    .map(text => Number(text.split(' ').pop())),counts)
  await pick(JSON.parse(baseline).creatures[0])
  await click('Sense radii')
  await click('Zoom in')
  await click('Zoom out')
  await click('Fit')
  await click('Sense radii')
  const ground = await point({x:520,y:392})
  await page.mouse.click(...ground)
  const cell = page.locator('.terrain dd')
  await cell.first().waitFor()
  assert.equal(await cell.first().innerText(), '32, 24')
  assert.equal(await cell.nth(2).innerText(), await page.evaluate(() =>
    window.events.WORLD.terrain.temperature[24*64+32].toFixed(3)))
  await page.mouse.wheel(0,-250)
  await page.mouse.click(...ground)
  assert.equal(await cell.first().innerText(), '32, 24')
  await click('Fit')
  console.log('WebGL, picking, cell temperature, zoom and overlays passed')
  await click('Step')
  await wait(() => window.events.SNAPSHOT.tick === 1)
  const depleted = await page.evaluate(() => window.events.SNAPSHOT.food.find(f => f.amountRatio < 1))
  await click('Reset')
  await wait(() => window.events.SNAPSHOT.tick === 0)
  await page.mouse.click(...await point({x:depleted.x + 21, y:depleted.y}))
  await page.getByText('27, 29', {exact:true}).waitFor()
  const startFood = await cell.last().innerText()
  await click('Step')
  await wait(text => document.querySelector('.terrain dd:last-of-type') &&
    [...document.querySelectorAll('.terrain dd')].at(-1).textContent !== text, startFood)
  await canvas.press('Enter')
  await page.locator('.activations i').first().waitFor()
  assert.equal(await page.locator('.activations i').count(),12)
  assert.equal(await page.locator('.experiments').count(),1)
  const download = async name => {
    const [file] = await Promise.all([page.waitForEvent('download'), click(name)])
    return require('node:fs/promises').readFile(await file.path(), 'utf8')
  }
  const genome = await download('Export genome · JSON')
  assert.equal(JSON.parse(genome).genome.topology,1)
  await page.locator('.experiments > summary').click()
  await page.locator('.world-settings summary').click()
  for (const [label,value] of [['Map columns','48'],['Map rows','40'],['Initial population','24'],['Food patches','80']]) {
    await page.getByLabel(label,{exact:true}).fill(value)
  }
  await page.getByLabel('Import genome').setInputFiles({
    name:'founder.json',mimeType:'application/json',buffer:Buffer.from(genome),
  })
  await page.getByLabel('Genetic groups',{exact:true}).check()
  await click('Restart with settings')
  await wait(() => window.events.SNAPSHOT.creatures.length === 24)
  const custom = JSON.parse(await save())
  assert.equal(custom.version,4)
  assert.equal(custom.world.amounts.length,80)
  assert.deepEqual(custom.world.creatures[0].genome,JSON.parse(genome).genome)
  await click('Step')
  await load()
  assert.equal(await tick(),0)
  await page.getByLabel('Biome filter').selectOption('1')
  await page.getByLabel('History window').selectOption('15')
  await page.getByLabel('Group filter').selectOption('1')
  const csv = await download('Export statistics · CSV')
  assert.ok(csv.includes(',Forest,1,'))
  await page.locator('.experiments > summary').click()
  await page.getByLabel('Import genome').setInputFiles({
    name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{'),
  })
  await click('Restart with settings')
  await page.getByRole('alert').filter({hasText:/Invalid genome/}).waitFor()
  assert.equal(await page.evaluate(() => window.events.SNAPSHOT.creatures.length),24)
  await replace(baseline)
  await load()
  console.log('Live cell food, neural activations, custom checkpoint, genome and filtered CSV passed')
  await click('Start')
  for (const speed of [1,2,5,10]) {
    await click(speed+'×')
    await wait(t => window.events.SNAPSHOT.tick > t, await tick())
  }
  await page.mouse.move(...ground)
  await page.mouse.down()
  await page.mouse.move(ground[0]+60,ground[1]+40,{steps:4})
  await page.mouse.up()
  await page.waitForFunction(() => window.events.STATS.stats.generations[2] > 0, null, {timeout:90000})
  await click('Pause')
  const checkpoint = await save()
  const world = JSON.parse(checkpoint)
  await click('Fit')
  await pick(world.creatures.find(c => c.generation >= 2))
  assert.equal(await tick(),world.tick)
  await click('Reset')
  await wait(() => window.events.SNAPSHOT.tick === 0)
  assert.equal(await page.locator('.cohorts dd').first().innerText(),'100')
  assert.equal(await page.locator('[aria-label="Creature inspector"]').count(),0)
  await page.reload()
  await canvas.waitFor()
  await load()
  assert.equal(await tick(),world.tick)
  await click('Step')
  const future = await save()
  await replace(checkpoint)
  await load()
  await click('Step')
  assert.equal(await save(),future)
  console.log('Transport, descendant, reset, IndexedDB reload and replay passed')
  await page.locator('.experiments > summary').click()
  for (const label of ['Paired births','Family trees','Hydration','Hunting','Thermal stress',
    'Genetic groups','Seasons','Migration']) await page.getByLabel(label,{exact:true}).check()
  assert.equal(await page.getByLabel('Pair threshold').inputValue(),'0.6')
  await click('+ Regional event')
  await page.getByLabel('Start tick').fill('1')
  await page.getByLabel('End tick').fill('2')
  await click('Restart with settings')
  await wait(() => window.events.SNAPSHOT.tick === 0)
  await page.getByText(/^Upcoming · drought/).waitFor()
  await click('Step')
  await page.getByText(/^Active · drought/).waitFor()
  await click('Step')
  await page.getByText(/^Ended · drought/).waitFor()
  await click('Grassland to Forest: 0')
  await page.getByText(/^Gold · Grassland/).waitFor()
  await page.locator('.groups button').filter({hasText:/^G1 ·/}).first().click()
  await page.setViewportSize({width:390,height:844})
  await canvas.press('Home')
  await canvas.press('ArrowRight')
  await canvas.press('+')
  await canvas.press('Enter')
  await page.locator('meter').waitFor()
  await click('Explore family of #0')
  await page.locator('.family-diagram svg').waitFor()
  await click('Show descendants')
  await click('Close')
  await wait(() => document.activeElement.classList.contains('family-open'))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await click('Reset')
  await wait(() => !document.querySelector('.family-open'))
  assert.equal(await page.locator('.groups [aria-pressed=true]').count(),0)
  // Controlled checkpoint with two half-siblings and one common ancestor.
  // Keep all data in the disposable test context.
  const fixture = JSON.parse(await save())
  // Simulate a later tick so the tick-zero group and history samples describe the founders.
  fixture.tick = 3
  fixture.elapsedSeconds = 3 / 30
  for (const [id,parents] of [[100,[0,1]],[101,[0,2]],[102,[100,101]]]) {
    const generation = id === 102 ? 2 : 1
    fixture.creatures.push({...structuredClone(fixture.creatures[0]), id, generation,
      parentId:parents[0], secondParentId:parents[1]})
    fixture.analysis.relatives.push({id, parents, generation, born:generation, died:null})
    fixture.births++
    fixture.nextCreatureId++
  }
  await replace(JSON.stringify(fixture))
  await load()
  const openFamily = async () => {
    await canvas.press('Shift+Enter')
    await click('Explore family of #102')
    await button('#100').waitFor()
    return page.locator('.family').innerText()
  }
  const graph = await openFamily()
  for (const parent of ['#100','#101']) {
    await click(parent)
    await page.getByText('Family of '+parent,{exact:true}).waitFor()
    await click('#0')
    await click('Show descendants')
    await button('#102').waitFor()
    await click('#102')
    await click('Back')
    await click('Show ancestors')
    await click('Back')
    await click('Back')
    await button('#100').waitFor()
  }
  await save()
  await load()
  assert.equal(await openFamily(),graph)
  await click('Close')
  console.log('Paired ancestry, Back and retained links passed')

  // Hold one thirsty creature still with a constant drinking signal.
  const terrain = await page.evaluate(() => {
    const {passable,biomes,cols,cellSize} = window.events.WORLD.terrain
    return {bank:passable.findIndex((v,i) => v && i%cols < cols-1 && biomes[i+1] === 2),
      inland:passable.findIndex((v,i) => v && [i-1,i+1,i-cols,i+cols].every(j => passable[j])),
      cols,cellSize}
  })
  for (const near of [true,false]) {
    const c = fixture.creatures[0]
    const i = near ? terrain.bank : terrain.inland
    assert.ok(i >= 0)
    const size = terrain.cellSize
    c.x = i%terrain.cols*size + (near ? size-c.radius-1 : size/2)
    c.y = (Math.floor(i/terrain.cols)+0.5)*size
    c.hydration = 0.5
    c.genome.network.hiddenOutputWeights.fill(0)
    c.genome.network.outputBias.fill(0)
    c.genome.network.outputBias[4] = 4
    await replace(JSON.stringify(fixture))
    await load()
    await canvas.press('Enter')
    await page.getByText(near ? 'In reach' : 'Out of reach',{exact:true}).waitFor()
    await click('Step')
    await wait(near => {
      const value = document.querySelector('meter')?.value
      return near ? value > 0.5 : value < 0.5
    }, near)
  }
  console.log('Hydration meter and bank eligibility passed')
  await click('Reset')
  await wait(() => window.events.SNAPSHOT.tick === 0)
  for (const data of ['{',JSON.stringify({...world,version:99})]) {
    await replace(data)
    await page.evaluate(() => { delete window.events.SAVE_ERROR })
    await click('Load')
    await wait(() => !!window.events.SAVE_ERROR)
    await notice('Invalid')
    assert.equal(await tick(),0)
  }
  await page.evaluate(() => { indexedDB.open = () => { throw new Error('Storage blocked') } })
  await click('Save')
  await notice('Save failed')
  await click('Step')
  await wait(() => window.events.SNAPSHOT.tick === 1)
  await click('Classic habitat')
  await button('Biome habitat').waitFor()
  assert.equal(await button('Temperature').count(),0)
  await click('Biome habitat')
  await button('Temperature').waitFor()
  assert.deepEqual(errors,[])
  console.log('Experiments, keyboard, mobile, family focus and storage failures passed')
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'],
  })
  try {
    await check(await browser.newPage({viewport:{width:1366,height:850}}))
  } finally { await browser.close() }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
