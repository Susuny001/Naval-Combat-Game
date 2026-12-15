"""Projection helper for interacting with the real rendered canvas in browser tests."""
def battlefield_point(canvas, x, y, height=0):
    return canvas.evaluate("""async (node,[x,y,height])=>{
      const app=document.querySelector('script[src$="/app.js"]');
      const {battleTransform}=await import(new URL("./game/helm.js",app.src));
      const r=node.getBoundingClientRect(),t=battleTransform(r.width,r.height,
        Number(node.dataset.cameraX),Number(node.dataset.cameraY),Number(node.dataset.cameraZoom),
        Number(node.dataset.cameraYaw),node.dataset.cameraPitch?Number(node.dataset.cameraPitch):null);
      return {x:t.a*x+t.c*y+t.x,y:t.b*x+t.d*y+t.y-t.up*height};
    }""",[x,y,height])

