// For looking at a map from many places at once: draws views into one sheet over the page
export function look(game, views, cols = 2, w = 287, h = 200) {
  const { THREE, renderer, scene } = game, c = document.querySelector('#sheet') || Object.assign(document.createElement('canvas'), { id: 'sheet' }); c.width = cols * w * 2; c.height = Math.ceil(views.length / cols) * h * 2; c.style.cssText = `position:fixed;left:0;top:0;z-index:99;width:${cols * w}px`; document.body.append(c); document.querySelector('#menu').classList.remove('on');
  const x = c.getContext('2d'), cam = new THREE.PerspectiveCamera(75, w / h, .05, 80), old = renderer.getSize(new THREE.Vector2()), r = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(w * 2, h * 2, false); const tris = [];
  views.forEach(([p, q], i) => { cam.position.set(...p); cam.lookAt(...q); cam.updateMatrixWorld(true); renderer.render(scene, cam); tris.push([renderer.info.render.triangles, renderer.info.render.calls]); x.drawImage(renderer.domElement, i % cols * w * 2, Math.floor(i / cols) * h * 2); });
  renderer.setPixelRatio(r); renderer.setSize(old.x, old.y); return tris;
}
