import {installJoystick} from './joystick.mjs';
import {decorPreviewFarm} from './decor-preview.mjs';
import {gardenDecorSpots} from './land.mjs';
import {clearDecorPosition} from './world-layout.mjs';
import {gardenHelperPosition,gardenHelperStart} from './garden-helper.mjs';
import {shoreWork} from './lake-social.mjs';
import {features, interactionRange as range, maps, plotPosition, route, size, taskMarkers, walkable} from './world-layout.mjs';
import {landscapeFor} from './landscapes.mjs';
import {pixelViewport} from './pixel/frames.mjs';
import {speechRange} from './game.mjs';
import {cropTaskPosition} from './pixel/crop-layout.mjs';
import {taskStyles,taskIcon} from './tasks.mjs';
import {yardPetPose} from './yard-pets.mjs';
import {createCoopHerd} from './coop-motion.mjs';
import {marketShoppers,marketShopperPose} from './market-life.mjs';
import {actionPoseSeconds, facingFromDelta, fishingBobber, gardenHelperPose, playerSpeed} from './world-motion.mjs';
import {actor, artReady, atmosphere, backgroundOwnsActor, coopForeground, createMapCursor, drawFishing, drawGardenDecor, drawGardenHelper, drawMapPointer, drawSpeech, drawTask, drawVillageFair, grass, hasSceneBackground, landscapeEntity, landscapeLife, drawPerson, water} from './world-art.mjs';

const directions={w:'up',ArrowUp:'up',s:'down',ArrowDown:'down',a:'left',ArrowLeft:'left',d:'right',ArrowRight:'right'};
const deltas={up:[0,-1],right:[1,0],down:[0,1],left:[-1,0]};
const distance=(p,x,y)=>Math.hypot(p.x-x,p.y-y);
const fieldScenery=landscapeFor('field').decor.map(item=>({...item,type:'scenery'}));
const fieldBuildingSize={house:{w:164,h:120},barn:{w:122,h:96},well:{w:32,h:46}};
const fieldLayerTypes=new Set(['house','barn','well','workshop','coop','plot']);
const effectStyle={
  till:['#b68756','#e2b983'],weed:['#638343','#c1bd6d'],water:['#65b9d1','#abe1e7'],plant:['#5eac61','#d1e4a0'],fertilize:['#dcaf56','#f6d795'],
  spray:['#8fbb7f','#cde2ae'],harvest:['#df9b43','#ffe387'],feed:['#bf9a58','#f4d986'],
  collect:['#e7c674','#fff0c8'],steal:['#df9e5a','#ffeab1'],upgrade:['#d6a354','#f9dd89'],
  aquaStock:['#81b792','#bce6c2'],aquaFeed:['#c49054','#ead38d'],aquaHarvest:['#79c5cb','#d0f1dd'],
  cast:['#87d1d7','#b9f0dd'],reel:['#84ced2','#e2f4c2'],
  animal:['#e0b982','#f5dbaa'],deal:['#dcaf57','#f7e797'],sell:['#dcaf57','#f7e797'],rest:['#e9c77d','#fff0b5'],
  buy:['#dcaf57','#f7e797'],list:['#dcaf57','#f7e797'],order:['#dcaf57','#f7e797'],craft:['#c69357','#f9dea2'],
};

export function createWorld(root, onInteract, landscape) {
  const canvas=root.querySelector('canvas'), context=canvas.getContext('2d');
  let renderer3D=null, renderRequest=0, use2D=()=>{};
  let terrainRevision=0;
  const layeredField=()=>sceneId==='field'&&Boolean(renderer3D);
  function fallback3D(){
    const repaint=layeredField();
    renderer3D?.dispose();
    renderer3D=null;
    if(repaint)paintTerrain();
    pointer=null;
    root.dataset.renderMode='2d';
  }
  async function setViewMode(mode,onFallback){
    const request=++renderRequest;
    if(mode==='2d'){fallback3D();return true;}
    if(renderer3D)return true;
    try{
      const {createWorld3D}=await import('./world-3d.mjs');
      if(request!==renderRequest)return false;
      use2D=()=>{fallback3D();onFallback();};
      renderer3D=createWorld3D(canvas,use2D);
      if(sceneId==='field')paintTerrain();
      root.dataset.renderMode='3d';
      pointer=null;
      return true;
    }catch{
      fallback3D();
      return false;
    }
  }
  const nativeScale=pixelViewport.width/size.width;
  let scale=nativeScale;
  canvas.width=pixelViewport.width;
  canvas.height=pixelViewport.height;
  context.setTransform(scale,0,0,scale,0,0);
  context.imageSmoothingEnabled=false;
  canvas.style.cursor=createMapCursor();
  const terrain=document.createElement('canvas');
  const ctx=terrain.getContext('2d');
  void artReady.then(()=>{if(sceneId)paintTerrain();});
  const keys=new Set();
  let stickX=0,stickY=0;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const interacted=root.querySelector('[data-world-act]');
  const hint=root.querySelector('[data-world-hint]');
  const radar=root.querySelector('[data-radar]'), mini=radar.getContext('2d');
  let sceneId, scene, snapshot, currentVisit, selectedPlot, camera={x:0,y:0}, bounds=size, view=size, activePage, marks=[];
  let observedAt=performance.now(), terrainKey='', peers=new Map(), speech=new Map(), scenery=[];
  let pointer=null, routeMarker=null;
  let coopHerd=createCoopHerd(),heldAnimal,heldAnimalId,animalHoldUntil=0;
  function holdAnimal(target){
    if(sceneId==='coop'&&target?.type==='animal'){
      heldAnimal=target.index;heldAnimalId=target.data?.id;animalHoldUntil=Infinity;
    }
  }
  function updateCoopAnimals(time){
    if(sceneId!=='coop')return;
    const animals=scene.actors.filter(a=>a.type==='animal');
    const heldIndex=heldAnimalId===undefined?heldAnimal:animals.find(a=>a.data.id===heldAnimalId)?.index;
    const held=new Set(time<animalHoldUntil&&heldIndex!==undefined?[heldIndex]:[]);
    const poses=coopHerd.update(animals,time,{reduced:reduce.matches,held});
    const points=new Map(scene.hotspots.filter(p=>p.type==='animal').map(p=>[p.index,p]));
    for(const pose of poses){
      const actor=animals.find(a=>a.index===pose.index);
      Object.assign(actor,pose);
      const point=points.get(pose.index);
      if(point){point.x=pose.x;point.y=pose.y;}
      if(pending?.type==='animal'&&pending.index===pose.index){pending.x=pose.x;pending.y=pose.y;}
    }
  }

  function paintTerrain(){
    terrain.width=Math.ceil(bounds.width*scale);
    terrain.height=Math.ceil(bounds.height*scale);
    ctx.scale(scale,scale);
    ctx.imageSmoothingEnabled=false;
    grass(ctx,maps[sceneId],sceneId,scene,{separateBuildings:layeredField()});
    terrainRevision++;
  }
  function sizeCanvas(){
    const nextScale=nativeScale;
    let width=pixelViewport.width, height=pixelViewport.height;
    if(landscape.matches){
      const rect=canvas.getBoundingClientRect();
      if(!rect.width||!rect.height)return;
      const aspect=rect.width/rect.height;
      width=Math.max(1,Math.round(Math.min(bounds.width,size.height*aspect)*nextScale));
      height=Math.max(1,Math.min(pixelViewport.height,Math.round(width/aspect)));
    }
    if(canvas.width===width&&canvas.height===height&&scale===nextScale)return;
    scale=nextScale;
    canvas.width=width;
    canvas.height=height;
    context.setTransform(scale,0,0,scale,0,0);
    context.imageSmoothingEnabled=false;
    view={width:width/scale,height:height/scale};
    pointer=null;
    shiftCamera(true);
  }
  new ResizeObserver(sizeCanvas).observe(canvas);
  landscape.addEventListener('change',sizeCanvas);

  let watchingHelper=false;
  function setWatchingHelper(value){
    watchingHelper=value;canvas.dataset.cameraTarget=value?'helper':'player';
    const button=root.querySelector('[data-player-camera]');if(button)button.hidden=!value;
  }
  function shiftCamera(immediate=false){
    const helper=watchingHelper&&sceneId==='field'?gardenHelperPose(helperJob,helperPaths,Math.max(helperTime,snapshot.now+(performance.now()-observedAt)/1000)):null;
    if(watchingHelper&&!helper){setWatchingHelper(false);immediate=true;}
    const focusX=helper?.x??x,focusY=helper?.y??y;
    const anchor=helper ? .62 : (sceneId==='field'||sceneId==='visit') ? .87 : .71;
    const horizontalInset=view.width*.22;
    const upperInset=view.height*(anchor-.12),lowerInset=view.height*Math.min(anchor+.12,.83);
    let left=camera.x,top=camera.y;
    if(immediate) {
      left=focusX-view.width*.5;
      top=focusY-view.height*anchor;
    } else {
      const screenX=focusX-camera.x,screenY=focusY-camera.y;
      if(screenX<horizontalInset)left=focusX-horizontalInset;
      else if(screenX>view.width-horizontalInset)left=focusX-(view.width-horizontalInset);
      if(screenY<upperInset)top=focusY-upperInset;
      else if(screenY>lowerInset)top=focusY-lowerInset;
    }
    left=Math.max(0,Math.min(bounds.width-view.width,left));
    top=Math.max(0,Math.min(bounds.height-view.height,top));
    camera.x=Math.round(left*scale)/scale;
    camera.y=Math.round(top*scale)/scale;
  }
  function drawRadar(){
    if(root.dataset.wide==='false')return;
    const sx=radar.width/bounds.width,sy=radar.height/bounds.height;
    mini.drawImage(terrain,0,0,radar.width,radar.height);
    mini.strokeStyle='#f8e8aa';mini.lineWidth=1;
    mini.strokeRect(camera.x*sx,camera.y*sy,view.width*sx,view.height*sy);
    for(const actor of scene.actors){
      if(actor.type!=='dock')continue;
      mini.fillStyle='#b3eef1';mini.fillRect(actor.x*sx-1,actor.y*sy-1,3,3);
    }
    mini.fillStyle='#fff5c5';mini.beginPath();mini.arc(x*sx,y*sy,2.1,0,2*Math.PI);mini.fill();
  }
  let x=236,y=221,facing='down',walking=false,walkDistance=0,waypoints=[],pending,onArrival,onApproachCancel,active,previousTime=0,poseStarted=0,pose='',effects=[],previewPose;
  let fishingDock=null,caughtFish=false,posePlot;
  let frameStarted=false;

  function setPosition([px,py],dir='down'){
    setWatchingHelper(false);
    releaseControls();
    delete canvas.dataset.pendingWork;
    x=px;y=py;facing=dir;stop();walkDistance=0;pose='';previewPose=null;effects=[];pointer=null;routeMarker=null;fishingDock=null;
    canvas.dataset.position=Math.round(x)+','+Math.round(y);
  }
  function stop() {
    const cancel=onApproachCancel;onApproachCancel=null;cancel?.();
    waypoints=[];pending=null;onArrival=null;walking=false;
    if(animalHoldUntil===Infinity)animalHoldUntil=performance.now()/1000+2.5;
  }
  function closest() {
    return scene?.hotspots.reduce((best,p)=>p.type!=='exit'&&distance(p,x,y)<=range&&(!best||distance(p,x,y)<distance(best,x,y))?p:best,null);
  }
  function refreshHint(){
    active=closest();
    const text=active?active.label:'Chọn một điểm trên bản đồ';
    if(hint.textContent!==text) hint.textContent=text;
    if(interacted.disabled===Boolean(active)){
      interacted.disabled=!active;
      root.toggleAttribute('data-interactable',Boolean(active));
    }
  }
  let helperJob, helperKey='', helperPaths=[], helperTime=0;
  function sync(id,data,{neighbor,selection,page=0,arrival,tasks=[]}={}){
    const visitChanged=neighbor?.id!==currentVisit;
    if(data!==snapshot)observedAt=performance.now();
    snapshot=data;selectedPlot=selection;
    if(sceneId!==id||id==='visit'&&visitChanged||arrival){
      coopHerd=createCoopHerd();heldAnimal=undefined;heldAnimalId=undefined;animalHoldUntil=0;
      sceneId=id;
      scenery=hasSceneBackground(id)?[]:landscapeFor(id).decor.map(item=>({...item,type:'scenery'}));
      root.dataset.scene=id;
      bounds=maps[id].bounds??size;
      radar.height=Math.round(radar.width*bounds.height/bounds.width);
      root.dataset.wide=String(bounds.width>size.width);
      setPosition(arrival??maps[id].spawn,maps[id].facing??'down');
      sizeCanvas();
      shiftCamera(true);
      peers.clear();
      speech.clear();
      terrainKey='';
    }
    if(activePage!==page)stop();
    activePage=page;
    currentVisit=neighbor?.id;
    scene=features(id,data,neighbor,page);
    if(['field','visit','neighbors'].includes(id)&&!walkable(scene,x,y)){
      const safe=clearDecorPosition(scene,[x,y]);
      if(safe[0]!==x||safe[1]!==y)setPosition(safe,facing);
    }
    if(id==='coop'&&pending?.type==='animal'){
      const current=scene.hotspots.find(p=>p.type==='animal'&&p.index===pending.index);
      if(!current||pending.data?.id!==undefined&&current.data?.id!==pending.data.id)stop();
    }
    updateCoopAnimals(performance.now()/1000);
    helperJob=(id==='field'?data.me:id==='visit'?neighbor:null)?.gardenHelperJob;
    const nextHelperKey=helperJob?[id,neighbor?.id??data.me.id,helperJob.startedAt].join(':'):'';
    if(nextHelperKey!==helperKey){
      helperKey=nextHelperKey;
      helperTime=0;
      let from=gardenHelperStart;
      helperPaths=helperJob?.steps.map(({index})=>{
        const to=gardenHelperPosition(index);
        const path=[from,...(route(scene,from,to)??[to])];
        from=path.at(-1);
        return path;
      })??[];
    }
    marks=taskMarkers(id,scene.hotspots,tasks).map(({point,task})=>({point,style:{...taskStyles[task.type],icon:taskIcon(task)}}));
    const visual=JSON.stringify(scene.ground);
    if(terrainKey!==visual){
      terrainKey=visual;
      paintTerrain();
    }
    canvas.dataset.map=id;
    canvas.setAttribute('aria-label','Bản đồ '+(id==='visit'&&neighbor?neighbor.name:maps[id].name));
    refreshHint();
    if(!frameStarted){frameStarted=true;requestAnimationFrame(frame);}
  }
  function use(target=closest()){
    if(!target)return;
    setWatchingHelper(false);
    holdAnimal(target);
    stop();
    onInteract(target);
    refreshHint();
  }
  function walkTo(px,py,target,callback) {
    const path=route(scene,[x,y],[px,py]);
    if(!path)return false;
    setWatchingHelper(false);
    const cancel=onApproachCancel;onApproachCancel=null;cancel?.();
    if(target?.type!=='animal'&&animalHoldUntil===Infinity)animalHoldUntil=performance.now()/1000;
    holdAnimal(target);
    waypoints=path;
    pending=target??null;
    onArrival=callback;
    return true;
  }
  function pointerLocation(event){
    const bounds=canvas.getBoundingClientRect();
    const u=(event.clientX-bounds.left)/bounds.width,v=(event.clientY-bounds.top)/bounds.height;
    const point=renderer3D?renderer3D.pick(u,v):{u,v};
    return point&&{x:point.u*view.width,y:point.v*view.height,target:point.target};
  }
  function pointerTarget(point){
    const item=point.target;
    return (item&&scene.hotspots.find(p=>p.type===item.type&&p.x===item.x&&p.index===item.index&&p.y>=item.y&&p.y-item.y<=16))
      ??targetAt(camera.x+point.x,camera.y+point.y);
  }
  function targetAt(px,py){
    return scene.hotspots.reduce((best,p)=>{
      if(p.type==='exit')return best;
      const dx=px-p.x,dy=py-(p.drawY??(p.type==='exit'?p.y:p.y-10));
      const distance=Math.hypot(dx,dy);
      const radius=p.type==='plot'?23:p.type==='exit'?16:p.w?Math.min(p.w*.5,32):20;
      const hit=p.hitBox?px>=p.hitBox.x&&px<=p.hitBox.x+p.hitBox.w&&py>=p.hitBox.y&&py<=p.hitBox.y+p.hitBox.h:
        ['house','neighbor','own-house'].includes(p.type)?Math.abs(dx)<=p.w/2&&Math.abs(dy)<=p.h/2+8:distance<=radius;
      return hit&&(!best||distance<best.distance)?{p,distance}:best;
    },null)?.p;
  }
  function approach(type,index,callback,{style,onCancel}={}){
    const points=scene?.hotspots.filter(p=>p.type===type&&(index===undefined||index===p.index)&&(style===undefined||p.style===style))??[];
    const dock=points.sort((a,b)=>distance(a,x,y)-distance(b,x,y))[0];
    if(!dock)return false;
    holdAnimal(dock);
    updateCoopAnimals(performance.now()/1000);
    if(distance(dock,x,y)<16){stop();callback?.();return true;}
    const started=walkTo(dock.x,dock.y,dock,callback);
    if(started)onApproachCancel=onCancel;
    if(!started&&heldAnimal===dock.index)animalHoldUntil=performance.now()/1000;
    return started;
  }
  function move(dx,dy,dt) {
    const len=Math.hypot(dx,dy);
    if(len<.001)return;
    const dist=Math.min(len,playerSpeed*dt), mx=dx/len*dist,my=dy/len*dist;
    const px=x,py=y;
    if(walkable(scene,x+mx,y)) x+=mx;
    if(walkable(scene,x,y+my)) y+=my;
    const traveled=Math.hypot(x-px,y-py);
    walking=traveled>.001;
    if(walking){
      walkDistance+=traveled;
      facing=facingFromDelta(x-px,y-py);
      pose='';
      canvas.dataset.position=Math.round(x)+','+Math.round(y);
    }
  }
  function nearestFishingDock(index){
    const type=sceneId==='visit'?'neighbor-fishing':'public-fishing';
    return scene.hotspots.filter(a=>a.type===type&&(index===undefined||a.index===index))
      .sort((a,b)=>distance(a,x,y)-distance(b,x,y))[0];
  }
  function particle(input,{cast,caught,preview=false,effectsOnly=false}={}) {
    const visualAction={helpWater:'water',releasePrank:'plant',catchPrank:'harvest',shoreStart:'weed',shoreTick:'weed'}[input.action]??input.action;
    const palette=effectStyle[visualAction];
    if(!palette||!scene)return;
    let target=null;
    if(input.action==='releasePrank'&&sceneId==='visit'||input.action==='catchPrank'&&sceneId==='field')target=plotPosition(input.index);
    if(input.action==='helpWater'&&sceneId==='visit')target=plotPosition(input.index);
    if(['shoreStart','shoreTick'].includes(input.action)&&sceneId==='lake')target=scene.hotspots.find(a=>a.type==='shore-work');
    if(['till','weed','water','plant','fertilize','spray','harvest'].includes(input.action)&&sceneId==='field') target=plotPosition(input.index);
    if(['feed','collect'].includes(input.action)&&sceneId==='coop') target=scene.hotspots.find(a=>a.type==='animal'&&a.index===input.index);
    if(input.action.startsWith('aqua')&&sceneId==='field') target=scene.hotspots.find(a=>a.type==='pond'&&a.index===input.index);
    if(input.action==='cast'||input.action==='reel'){
      const dock=nearestFishingDock(cast?.index);
      if(!dock||distance(dock,x,y)>=range)return;
      fishingDock=dock;
      caughtFish=!!caught;
      facing=dock.side;
      target=fishingBobber(dock);
    }
    if(input.action==='steal'&&sceneId==='visit') target=input.source==='garden'?plotPosition(input.index):scene.hotspots.find(a=>a.type==='barn');
    const spot=target??{x,y};
    const now=performance.now();
    if(!effectsOnly){pose=visualAction==='weed'?'till':visualAction;posePlot=input.index;poseStarted=now;}
    if(input.action!=='cast'&&input.action!=='reel'&&target&&distance(target,x,y)<64) {
      facing=facingFromDelta(target.x-x,target.y-y);
    }
    if(preview){
      const token={started:poseStarted};previewPose=token;
      canvas.dataset.pendingWork=visualAction;
      return confirmed=>{if(previewPose===token){previewPose=null;delete canvas.dataset.pendingWork;if(!confirmed&&poseStarted===token.started)pose='';}};
    }
    const delay={till:350,weed:350,plant:320,cast:420}[input.action]??0;
    effects.push({x:spot.x,y:spot.y,time:now+delay,palette});
    if(input.action==='plant'&&target&&!reduce.matches){
      effects.push({x:spot.x,y:spot.y,fromX:x,fromY:y-14,time:now+90,palette,seeds:true});
    }
  }
  function drawEffects(now) {
    effects=effects.filter(e=>now-e.time<780);
    for(const e of effects){
      if(now<e.time)continue;
      if(e.seeds){
        for(let i=0;i<5;i++){
          const travel=(now-e.time-i*26)/260;
          if(travel<0||travel>1)continue;
          context.fillStyle=i%2?'#e1bd79':'#c3914c';
          context.fillRect(Math.round(e.fromX+(e.x-e.fromX+i*2-4)*travel),Math.round(e.fromY+(e.y-e.fromY)*travel-13*Math.sin(Math.PI*travel)),2,2);
        }
        continue;
      }
      for(let n=0;n<(reduce.matches?4:12);n++) {
        const life=reduce.matches?.27:(now-e.time)/780, angle=n*2.399;
        context.globalAlpha=Math.max(0,1-life);
        context.fillStyle=e.palette[n%2];
        const px=e.x+Math.cos(angle)*life*(10+n*2), py=e.y-4+Math.sin(angle)*life*(10+n)-life*22;
        context.fillRect(Math.round(px),Math.round(py),n%3===0?4:2,n%3===0?3:2);
      }
      context.globalAlpha=1;
    }
  }
  function frame(now){
    const dt=Math.min(Math.max(0,(now-previousTime)/1000),.035);
    previousTime=now;
    if(!scene||document.hidden){requestAnimationFrame(frame);return;}
    updateCoopAnimals(now/1000);
    walking=false;
    if(!document.querySelector('dialog[open]')){
      if(keys.size||stickX||stickY) {
        const [dx,dy]=[...keys].reduce(([a,b],key)=>[a+deltas[key][0],b+deltas[key][1]],[stickX,stickY]);
        move(dx*100,dy*100,dt);
      } else if(waypoints.length) {
        while(waypoints.length&&Math.hypot(waypoints[0][0]-x,waypoints[0][1]-y)<1.1){
          waypoints.shift();
        }
        if(waypoints.length){
          const [px,py]=waypoints[0];
          move(px-x,py-y,dt);
          if(!walking&&dt>0)stop();
        } else if(pending){
          const next=pending, callback=onArrival;
          const cancelled=onApproachCancel;onApproachCancel=null;
          stop();
          if(distance(next,x,y)<range){
            if(callback)callback();
            else use(next);
          }else cancelled?.();
        }
      }
    }
    if(!walking)walkDistance=0;
    refreshHint();
    const t=now/1000, ambient=reduce.matches?0:t;
    shiftCamera();
    const {x:cameraX,y:cameraY}=camera;
    const frameX=Math.round(cameraX*scale),frameY=Math.round(cameraY*scale);
    const field3D=layeredField();
    if(field3D)context.clearRect(0,0,view.width,view.height);
    else context.drawImage(terrain,frameX,frameY,canvas.width,canvas.height,0,0,view.width,view.height);
    const fieldLayers=field3D?{terrain,terrainRevision,frameX,frameY,cameraX,cameraY,view,objects:[]}:null;
    context.save();context.translate(-cameraX,-cameraY);
    if(sceneId==='market')drawVillageFair(context,snapshot.villageDrive);
    const wind=snapshot.weather.id==='storm'?2.5:snapshot.weather.id==='wind'?1.8:1;
    water(context,scene,ambient,wind);
    const hovered=pointer?pointerTarget(pointer):null;
    const highlight=hovered??active;
    if(highlight&&highlight.type!=='plot'&&highlight.type!=='exit'){
      drawMapPointer(context,highlight.x,highlight.y-2,ambient,{opacity:hovered?1:.68});
    }
    if(routeMarker){
      if(!waypoints.length&&routeMarker.until===Infinity)routeMarker.until=now+500;
      if(now>=routeMarker.until)routeMarker=null;
      else drawMapPointer(context,routeMarker.x,routeMarker.y,ambient,{blocked:routeMarker.blocked,opacity:Math.min(1,(routeMarker.until-now)/280)});
    }
    const highlightedPlot=highlight?.type==='plot'?highlight.index:null;
    for(const index of new Set([sceneId==='field'?selectedPlot:null,highlightedPlot])){
      if(!Number.isInteger(index))continue;
      const {x:px,y:py}=plotPosition(index);
      context.strokeStyle=index===highlightedPlot?'#fff1bd':'#dfb873';
      context.lineWidth=1.6;
      context.beginPath();context.roundRect(px-24.5,py-14.5,49,28,4);context.stroke();
    }
    for(const peer of peers.values()){
      const dx=peer.goalX-peer.x,dy=peer.goalY-peer.y;
      const remaining=Math.hypot(dx,dy);
      peer.walking=!reduce.matches&&remaining>.55&&dt>0;
      if(peer.walking){
        const traveled=Math.min(remaining,dt*playerSpeed);
        const blend=traveled/remaining;
        peer.x+=dx*blend;peer.y+=dy*blend;
        peer.walkDistance+=traveled;
        peer.facing=facingFromDelta(dx,dy);
      }else{
        if(reduce.matches||remaining<=.55){
          peer.x=peer.goalX;peer.y=peer.goalY;
        }
        peer.walkDistance=0;
        peer.facing=peer.goalFacing;
      }
    }
    const player={type:'player',player:snapshot.me.id,avatar:snapshot.me.avatar,x,y};
    const observed=snapshot.now+(now-observedAt)/1000;
    helperTime=Math.max(helperTime,observed);
    const helper=gardenHelperPose(helperJob,helperPaths,helperTime);
    const fair=snapshot.villageDrive;
    const visitors=fair?.version===3?marketShoppers.slice(0,fair.completed?3:fair.stalls.some(s=>s.credit>0)?2:1):marketShoppers;
    const shoppers=sceneId==='market'?visitors.map(shopper=>({...marketShopperPose(shopper,ambient,reduce.matches),type:'market-shopper'})):[];
    const sceneScenery=field3D?fieldScenery:scenery;
    const sprites=[...scene.actors.filter(item=>field3D||!backgroundOwnsActor(sceneId,item.type)).map(item=>item.type==='yard-pet'?{...item,...yardPetPose(item.species,ambient,reduce.matches)}:item),...shoppers,...sceneScenery,...peers.values(),player,...(helper?[helper]:[])].sort((a,b)=>a.y-b.y);
    const gameNow=snapshot.now+Math.floor((now-observedAt)/1000);
    const daylight=Math.max(0,Math.min(1,1-(snapshot.dayEnds-gameNow)/snapshot.dayLength));
    const cast=snapshot.me.fishing?.cast;
    const fishingHere=cast&&cast.expires>=gameNow&&(sceneId==='lake'&&cast.source==='public'||sceneId==='visit'&&cast.source==='pond'&&cast.target===currentVisit);
    const dock=fishingDock??(fishingHere&&nearestFishingDock(cast.index));
    for(const a of sprites) {
      const visualSize=field3D?fieldBuildingSize[a.type]??a:null;
      const reach=a.type==='fence-front'?a.area.w/2+4:Math.max(75,(visualSize?.w??0)/2+12);
      if(a.x<cameraX-reach||a.y<cameraY-28||a.x>cameraX+view.width+reach||a.y>cameraY+view.height+Math.max(95,visualSize?.h??0))continue;
      const isPlanting=a.type==='plot'&&a.index===posePlot&&pose==='plant'&&!reduce.matches&&now-poseStarted<380;
      if(field3D&&fieldLayerTypes.has(a.type)){
        const visual=a.type==='plot'?a:{...a,...fieldBuildingSize[a.type],groundAnchored:true};
        fieldLayers.objects.push({item:visual,paint:c=>actor(c,isPlanting?{...visual,data:null}:visual,ambient,snapshot)});
      }else if(a.type==='player'){
        const shore=!walking&&sceneId==='lake'&&snapshot.me.shoreJob&&gameNow-snapshot.me.shoreJob.lastAt<=shoreWork.pulseGap&&Math.hypot(x-shoreWork.x,y-shoreWork.y)<=range;
        const elapsed=shore?ambient%actionPoseSeconds.till:previewPose&&previewPose.started===poseStarted?((now-poseStarted)/1000)%(actionPoseSeconds[pose]??.75):(now-poseStarted)/1000;
        const action=shore?'till':!walking&&elapsed<(actionPoseSeconds[pose]??.75)?pose:'';
        const fishing=!walking&&dock&&distance(dock,x,y)<range&&(action==='cast'||action==='reel'||fishingHere);
        const poseTime=reduce.matches?(actionPoseSeconds[action]??0)*.55:elapsed;
        drawPerson(context,x,y,fishing?dock.side:facing,ambient,{avatar:a.avatar,walking:walking&&!reduce.matches,walkDistance,action,elapsed:poseTime});
        if(fishing)drawFishing(context,x,y,dock,{action:action==='cast'||action==='reel'?action:'hold',
          elapsed:poseTime,ambient,bite:!!cast&&cast.ready<=gameNow,caught:caughtFish,reduced:reduce.matches});
      }
      else if(a.type==='peer'){
        drawPerson(context,a.x,a.y,a.facing,ambient,{avatar:a.avatar,walking:a.walking,walkDistance:a.walkDistance,style:'peer'});
        context.font='500 6px sans-serif';context.textAlign='center';
        const name=a.name.slice(0,24), width=context.measureText(name).width+7;
        const labelY=a.y-52;
        context.fillStyle='#254438d9';context.beginPath();context.roundRect(a.x-width*.5,labelY,width,9,2);context.fill();
        context.fillStyle='#fff3d3';context.fillText(name,a.x,labelY+6.4);
      } else if(a.type==='scenery')landscapeEntity(context,a,ambient,daylight);
      else if(a.type==='garden-decor')drawGardenDecor(context,a,daylight);
      else if(a.type==='garden-helper')drawGardenHelper(context,a,a.plot===undefined?null:plotPosition(a.plot),reduce.matches);
      else if(isPlanting)
        actor(context,{...a,data:null},ambient,snapshot);
      else actor(context,a.type==='neighbor'?{...a,selected:(pending?.id===a.id||active?.id===a.id)}:a,ambient,snapshot);
    }
    if(sceneId==='coop'&&!hasSceneBackground(sceneId))coopForeground(context,scene);
    if(sceneId==='home'){
      const bed=scene.hotspots.find(item=>item.type==='bed');
      const resting=snapshot.me.wellness.restUntil>gameNow;
      context.save();
      context.font='700 8px system-ui';context.textAlign='center';
      context.fillStyle='#41563a';context.beginPath();
      context.roundRect(bed.x-83,bed.y-25,66,13,6);context.fill();
      context.fillStyle='#fff5d5';
      context.fillText('Giường nghỉ',bed.x-50,bed.y-16);
      if(resting){
        const drift=reduce.matches?0:Math.sin(ambient*3)*1.8;
        context.fillText('Z',x+12,y-32+drift);
        context.fillText('z',x+19,y-39+drift);
      }
      context.restore();
    } else if(!reduce.matches)landscapeLife(context,sceneId,ambient);
    for(const {point,style} of marks){
      const pos=point.type==='plot'?cropTaskPosition({...point,y:point.drawY}):{x:point.x,y:point.y-(point.type==='animal'?32:22)};
      if(pos.x>=cameraX&&pos.x<=cameraX+view.width&&pos.y>=cameraY&&pos.y<=cameraY+view.height){
        drawTask(context,pos.x,pos.y+(point.type==='plot'?0:Math.sin(ambient*2+pos.x)*.65),style);
      }
    }
    drawEffects(now);
    context.restore();
    if(sceneId!=='home'&&sceneId!=='workshop')atmosphere(context,ambient,snapshot.weather.id,reduce.matches,daylight,view);
    if(speech.size){
      context.save();context.translate(-cameraX,-cameraY);
      for(const person of [...peers.values(),player]){
        const bubble=speech.get(person.player);
        if(!bubble||bubble.deadline<=now||distance(person,x,y)>speechRange)continue;
        if(person.x<cameraX||person.x>cameraX+view.width||person.y<cameraY||person.y>cameraY+view.height)continue;
        drawSpeech(context,bubble,person.x,person.y-(person.type==='peer'?56:49),cameraX,cameraY,view.width);
      }
      context.restore();
    }
    if(renderer3D){
      try{renderer3D.render(fieldLayers);}catch{use2D();}
    }
    drawRadar();
    requestAnimationFrame(frame);
  }
  const down=event=>{
    if(!scene||event.ctrlKey||event.altKey||event.metaKey||document.querySelector('dialog[open]')||event.target.matches('input,select,textarea,[contenteditable="true"]'))return;
    const letter=event.key.length===1?event.key.toLowerCase():event.key;
    if(letter==='e'||(letter===' '&&event.target===canvas)){
      event.preventDefault();
      if(!event.repeat)use();
      return;
    }
    const direction=directions[letter];
    if(!direction)return;
    event.preventDefault();setWatchingHelper(false);stop();routeMarker=null;keys.add(direction);
  };
  window.addEventListener('keydown',down);
  window.addEventListener('keyup',e=>keys.delete(directions[e.key.length===1?e.key.toLowerCase():e.key]));
  function releaseControls(){
    keys.clear();
    resetJoystick();
  }
  window.addEventListener('blur',releaseControls);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseControls();});
  canvas.addEventListener('pointermove',event=>{
    if(event.pointerType!=='touch')pointer=pointerLocation(event);
  });
  canvas.addEventListener('pointerleave',()=>{pointer=null;});
  // Activate on click so a touch cannot also press a newly opened dialog button.
  canvas.addEventListener('click',event=>{
    if(!scene||event.button!==0) return;
    const point=pointerLocation(event);
    if(!point)return;
    const px=camera.x+point.x,py=camera.y+point.y,target=pointerTarget(point);
    if(target&&distance(target,x,y)<range){routeMarker=null;use(target);}
    else if(walkTo(target?.x??px,target?.y??py,target)){
      const [x,y]=waypoints.at(-1);
      routeMarker={x,y,until:Infinity};
    }else routeMarker={x:px,y:py,blocked:true,until:performance.now()+600};
  });
  const resetJoystick=installJoystick(root.querySelector('[data-joystick]'),{
    enabled:()=>!!scene&&!document.querySelector('dialog[open]'),
    onStart:()=>{setWatchingHelper(false);stop();routeMarker=null;},
    onChange:(dx,dy)=>{stickX=dx;stickY=dy;},
  });
  new MutationObserver(()=>{if(document.querySelector('dialog[open]'))releaseControls();})
    .observe(document.querySelector('#dialog'),{attributes:true,attributeFilter:['open']});
  interacted.addEventListener('click',()=>use());
  function setPeers(players){
    const next=new Map();
    for(const player of players){
      const previous=peers.get(player.player);
      next.set(player.player,{type:'peer',player:player.player,avatar:player.avatar,name:player.name,x:previous?.x??player.x,y:previous?.y??player.y,goalX:player.x,goalY:player.y,
        facing:previous?.facing??player.facing,goalFacing:player.facing,walkDistance:previous?.walkDistance??0});
    }
    peers=next;
  }
  function setSpeech(messages){
    speech=new Map(messages.map(message=>{
      const previous=speech.get(message.player);
      return [message.player,{...message,layout:previous?.key===message.key?previous.layout:undefined}];
    }));
  }
  const position=()=>({x:Math.round(x),y:Math.round(y),facing,walking});
  function watchHelper(){
    if(sceneId!=='field'||!gardenHelperPose(helperJob,helperPaths,Math.max(helperTime,snapshot.now+(performance.now()-observedAt)/1000)))return false;
    setWatchingHelper(true);shiftCamera(true);return true;
  }
  function followPlayer(){setWatchingHelper(false);shiftCamera(true);}
  async function renderDecorPreview(targetCanvas,item,target,theme){
    await artReady;
    if(!targetCanvas.isConnected)return;
    const farm=decorPreviewFarm(snapshot.me,item,target,theme);
    if(!farm)return;
    const data={...snapshot,me:farm},preview=features('field',data),spot=gardenDecorSpots[target];
    const daylight=Math.max(0,Math.min(1,1-(data.dayEnds-data.now)/data.dayLength));
    const map=maps.field,area=map.bounds??size;
    const left=Math.max(0,Math.min(area.width-size.width,spot.x-size.width/2));
    const top=Math.max(0,Math.min(area.height-size.height,spot.y-size.height*.6));
    targetCanvas.width=pixelViewport.width;targetCanvas.height=pixelViewport.height;
    const c=targetCanvas.getContext('2d'),s=pixelViewport.width/size.width;
    c.scale(s,s);c.imageSmoothingEnabled=false;c.translate(-left,-top);
    grass(c,map,'field',preview);water(c,preview,0,1);
    const person=sceneId==='field'?{x,y}:map.spawn?{x:map.spawn[0],y:map.spawn[1]}:null;
    const actors=preview.actors.filter(a=>!backgroundOwnsActor('field',a.type));
    if(person)actors.push({...person,type:'preview-player'});
    for(const a of actors.sort((a,b)=>a.y-b.y)){
      if(a.type==='garden-decor')drawGardenDecor(c,a,daylight);
      else if(a.type==='preview-player')drawPerson(c,a.x,a.y,'down',0,{avatar:farm.avatar});
      else actor(c,a,0,data);
    }
    drawMapPointer(c,spot.x,spot.y+3,0,{opacity:.8});
    c.setTransform(s,0,0,s,0,0);
    atmosphere(c,0,data.weather.id,true,daylight,size);
  }
  return {sync,particle,approach,position,setPeers,setSpeech,watchHelper,followPlayer,renderDecorPreview,setViewMode,startWork:input=>particle(input,{preview:true})};
}
