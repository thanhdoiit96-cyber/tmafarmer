import * as THREE from './vendor/three/three.module.min.mjs';

const tilt=Math.PI/7;
const buildingTilt=Math.PI/4;
const plotHeight=3;
function pixelTexture(canvas){
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.magFilter=THREE.NearestFilter;
  texture.minFilter=THREE.NearestFilter;
  texture.generateMipmaps=false;
  return texture;
}

export function createWorld3D(source,onLost){
  const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'low-power'});
  renderer.localClippingEnabled=true;
  const canvas=renderer.domElement;
  canvas.className='world-3d';
  canvas.setAttribute('aria-hidden','true');
  canvas.hidden=true;
  canvas.addEventListener('webglcontextlost',onLost);
  source.after(canvas);

  const scene=new THREE.Scene();
  scene.background=new THREE.Color('#56775a');
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,0.1,20);
  camera.position.set(0,Math.cos(tilt)*5,Math.sin(tilt)*5);
  camera.lookAt(0,0,0);
  const surface=new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial());
  surface.rotation.x=-Math.PI/2;
  const overlay=new THREE.Mesh(surface.geometry,new THREE.MeshBasicMaterial({transparent:true,depthWrite:false}));
  overlay.rotation.copy(surface.rotation);
  const objects=new THREE.Group();
  const sideClips=[new THREE.Plane(new THREE.Vector3(1,0,0)),new THREE.Plane(new THREE.Vector3(-1,0,0))];
  const base=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshLambertMaterial({color:'#9d754f'}));
  const soil=new THREE.MeshLambertMaterial({color:'#79543d',clippingPlanes:sideClips});
  const light=new THREE.DirectionalLight('#ffdfab',2);
  light.position.set(-3,4,2);
  scene.add(surface,overlay,objects,base,new THREE.AmbientLight('#ddedda',1.2),light);

  const raycaster=new THREE.Raycaster(), ndc=new THREE.Vector2();
  const layers=new Map();
  let width=0,height=0,texture,groundTexture,revision,field=null;
  function release(layer){
    const {mesh,bed,texture}=layer;
    objects.remove(mesh);
    if(bed)objects.remove(bed);
    mesh.material.dispose();
    texture.dispose();
  }
  function updateField(next){
    if(!next){
      if(!groundTexture)return;
      for(const layer of layers.values())release(layer);
      layers.clear();
      groundTexture.dispose();
      groundTexture=null;
      return;
    }
    const {terrain,terrainRevision,frameX,frameY,view,cameraX,cameraY}=next;
    if(!groundTexture||revision!==terrainRevision){
      groundTexture?.dispose();
      groundTexture=pixelTexture(terrain);
      revision=terrainRevision;
    }
    groundTexture.repeat.set(width/terrain.width,height/terrain.height);
    groundTexture.offset.set(frameX/terrain.width,1-(frameY+height)/terrain.height);
    const unit=1/view.height;
    const centerX=cameraX+view.width/2, centerY=cameraY+view.height/2;
    overlay.position.y=(plotHeight+.5)*unit;
    const visible=new Set();
    for(const {item,paint} of next.objects){
      const {type,x,y,w,h}=item, plot=type==='plot';
      const key=plot?'plot:'+item.index:[type,x,y].join(':');
      visible.add(key);
      let layer=layers.get(key);
      if(!layer){
        const half=plot?32:Math.ceil(w/2)+10;
        const top=plot?56:Math.ceil(h)+6;
        const bottom=plot?17:9;
        const sprite=document.createElement('canvas');
        sprite.width=half*4;sprite.height=(top+bottom)*2;
        const ctx=sprite.getContext('2d',{willReadFrequently:true});
        const texture=pixelTexture(sprite);
        const mesh=new THREE.Mesh(surface.geometry,new THREE.MeshBasicMaterial({map:texture,alphaTest:.18,clippingPlanes:sideClips}));
        mesh.userData.layerKey=key;
        mesh.rotation.x=plot?-Math.PI/2:-buildingTilt;
        const bed=plot?new THREE.Mesh(base.geometry,soil):null;
        objects.add(mesh);
        if(bed)objects.add(bed);
        layer={mesh,texture,ctx,half,top,bottom,bed};
        layers.set(key,layer);
      }
      const {mesh,ctx,half,top,bottom,bed}=layer;
      const paintKey=terrainRevision+':'+(item.level??0);
      if(plot||layer.paintKey!==paintKey){
        ctx.setTransform(2,0,0,2,2*(half-x),2*(top-y));
        ctx.clearRect(x-half,y-top,half*2,top+bottom);
        ctx.imageSmoothingEnabled=false;
        paint(ctx);
        layer.texture.needsUpdate=true;
        layer.paintKey=paintKey;
      }
      const rise=plot?0:Math.cos(tilt)/Math.sin(tilt+buildingTilt);
      const middle=(top-bottom)/2;
      mesh.scale.set(half*2*unit,(top+bottom)*unit*(plot?1:rise),1);
      mesh.position.set((x-centerX)*unit,
        (plot?plotHeight:middle*rise*Math.sin(buildingTilt))*unit,
        (y-centerY-middle*(plot?1:rise*Math.cos(buildingTilt)))*unit);
      if(bed){
        bed.scale.set(36*unit,(plotHeight-.5)*unit,22*unit);
        bed.position.set((x-centerX)*unit,(plotHeight-.5)*.5*unit,(y-centerY)*unit);
      }
      layer.item=item;
    }
    for(const [key,layer] of layers){
      if(visible.has(key))continue;
      release(layer);
      layers.delete(key);
    }
  }
  return {
    render(nextField){
      if(width!==source.width||height!==source.height){
        width=source.width;height=source.height;
        // A canvas resize also changes the size of its GPU texture storage.
        texture?.dispose();
        texture=pixelTexture(source);
        overlay.material.map=texture;
        overlay.material.needsUpdate=true;
        const aspect=width/height;
        for(const plane of sideClips)plane.constant=aspect/2;
        renderer.setSize(width,height,false);
        surface.scale.set(aspect,1,1);
        overlay.scale.copy(surface.scale);
        base.scale.set(aspect,.07,1);
        base.position.y=-.036;
        camera.left=-aspect*.53;camera.right=aspect*.53;
        camera.top=.53;camera.bottom=-.53;
        camera.updateProjectionMatrix();
      }
      updateField(nextField);
      field=nextField;
      overlay.visible=Boolean(field);
      const map=field?groundTexture:texture;
      if(surface.material.map!==map){
        surface.material.map=map;
        surface.material.needsUpdate=true;
      }
      texture.needsUpdate=true;
      renderer.render(scene,camera);
      canvas.hidden=false;
    },
    pick(u,v){
      if(canvas.hidden)return {u,v};
      ndc.set(u*2-1,1-v*2);
      raycaster.setFromCamera(ndc,camera);
      if(field){
        const hits=raycaster.intersectObjects(objects.children,false);
        for(const hit of hits){
          if(sideClips.some(plane=>plane.distanceToPoint(hit.point)<0))continue;
          const layer=layers.get(hit.object.userData.layerKey);
          if(!layer)continue;
          const {ctx,item,half,top,bottom}=layer;
          const {x,y}=hit.uv;
          const px=Math.min(ctx.canvas.width-1,Math.floor(x*ctx.canvas.width));
          const py=Math.min(ctx.canvas.height-1,Math.floor((1-y)*ctx.canvas.height));
          if(ctx.getImageData(px,py,1,1).data[3]<46)continue;
          return {u:(item.x-half+x*half*2-field.cameraX)/field.view.width,
            v:(item.y-top+(1-y)*(top+bottom)-field.cameraY)/field.view.height,target:item};
        }
      }
      const hit=raycaster.intersectObject(surface,false)[0];
      return hit?{u:hit.uv.x,v:1-hit.uv.y}:null;
    },
    dispose(){
      canvas.removeEventListener('webglcontextlost',onLost);
      updateField(null);
      surface.geometry.dispose();surface.material.dispose();
      overlay.material.dispose();soil.dispose();
      base.geometry.dispose();base.material.dispose();
      texture?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
