import * as THREE from './vendor/three/three.module.min.mjs';

export function createWorld3D(source,onLost){
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'low-power'});
  const canvas=renderer.domElement;
  canvas.className='world-3d';
  canvas.setAttribute('aria-hidden','true');
  canvas.hidden=true;
  canvas.addEventListener('webglcontextlost',onLost);
  source.after(canvas);

  const scene=new THREE.Scene();
  scene.background=new THREE.Color('#56775a');
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,0.1,20);
  camera.position.set(0,Math.cos(Math.PI/7)*5,Math.sin(Math.PI/7)*5);
  camera.lookAt(0,0,0);
  const surface=new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial());
  surface.rotation.x=-Math.PI/2;
  const base=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial({color:'#9d754f'}));
  const light=new THREE.DirectionalLight('#ffdfab',2);
  light.position.set(-3,4,2);
  scene.add(surface,base,new THREE.AmbientLight('#ddedda',1.2),light);

  const raycaster=new THREE.Raycaster(), ndc=new THREE.Vector2();
  let width=0,height=0,texture;
  return {
    render(){
      if(width!==source.width||height!==source.height){
        width=source.width;height=source.height;
        // A canvas resize also changes the size of its GPU texture storage.
        texture?.dispose();
        texture=new THREE.CanvasTexture(source);
        texture.colorSpace=THREE.SRGBColorSpace;
        texture.magFilter=THREE.NearestFilter;
        texture.minFilter=THREE.NearestFilter;
        texture.generateMipmaps=false;
        surface.material.map=texture;
        surface.material.needsUpdate=true;
        const aspect=width/height;
        renderer.setSize(width,height,false);
        surface.scale.set(aspect,1,1);
        base.scale.set(aspect,.07,1);
        base.position.y=-.036;
        camera.left=-aspect*.53;camera.right=aspect*.53;
        camera.top=.53;camera.bottom=-.53;
        camera.updateProjectionMatrix();
      }
      texture.needsUpdate=true;
      renderer.render(scene,camera);
      canvas.hidden=false;
    },
    pick(u,v){
      if(canvas.hidden)return {u,v};
      ndc.set(u*2-1,1-v*2);
      raycaster.setFromCamera(ndc,camera);
      const hit=raycaster.intersectObject(surface,false)[0];
      return hit?{u:hit.uv.x,v:1-hit.uv.y}:null;
    },
    dispose(){
      canvas.removeEventListener('webglcontextlost',onLost);
      surface.geometry.dispose();surface.material.dispose();
      base.geometry.dispose();base.material.dispose();
      texture?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
