import { fromEyes } from './embed.mjs'
import { createStage } from './stage.mjs'

const pet = window.deskPet
const canvas = document.querySelector('canvas')
let dragging = false, stage
let lastHit = true, mouseX = -1, mouseY = -1
const mask = document.createElement('canvas')
const hitContext = mask.getContext('2d', { willReadFrequently: true })
function hit() {
  if (dragging || mouseX < 0 || mouseY < 0 || mouseX >= innerWidth || mouseY >= innerHeight) return
  const inside = hitContext.getImageData(mouseX, mouseY, 1, 1).data[3] > 16
  if (inside !== lastHit) pet.hit(lastHit = inside)
}
window.addEventListener('mousemove', e => {
  mouseX = e.clientX
  mouseY = e.clientY
  hit()
})
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0 || e.ctrlKey) return
  dragging = true
  canvas.setPointerCapture(e.pointerId)
  pet.drag('begin')
})
function endDrag() {
  if (!dragging) return
  dragging = false
  pet.drag('end')
  hit()
}
canvas.addEventListener('lostpointercapture', endDrag)
canvas.addEventListener('pointerup', endDrag)
window.addEventListener('blur', endDrag)
window.addEventListener('contextmenu', e => {
  e.preventDefault()
  pet.menu(stage?.sleeping)
})

function updateHitMask() {
  if (mask.width !== innerWidth || mask.height !== innerHeight) {
    mask.width = innerWidth
    mask.height = innerHeight
  }
  hitContext.clearRect(0, 0, innerWidth, innerHeight)
  hitContext.drawImage(canvas, 0, 0, innerWidth, innerHeight)
  hit()
}

function failed(error) {
  console.error(error.stack || error)
  pet.failed()
}

async function start() {
  stage = await createStage(canvas, {
    initial: new URLSearchParams(location.search).get('activity') || null,
    onPaint: updateHitMask, onPlaying: fps => pet.playing(fps), onFailure: failed,
  })
  pet.onChange(stage.change)
  pet.onPointer(at => stage.point(at && fromEyes(canvas.getBoundingClientRect(), at)))
  pet.onCarry(stage.carry)
  pet.ready()
}
start().catch(failed)
