import { WIRE_CONNECTIONS, wireProgress, createSequenceController } from "./sequence-contract.mjs";
import { solvePlanarTwoBone } from "./ik.mjs";
import { loadGltfAsset } from "./asset-loader.mjs";
import { getDialogueActionAt } from "./robot-dialogue.mjs?v=20261202-robot-dialogue2";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const disposeObject = root => {
 if (!root) return;
 const geometries=new Set(),materials=new Set(),textures=new Set();
 root.traverse?.(object=>{
  if(object.geometry)geometries.add(object.geometry);
  const list=Array.isArray(object.material)?object.material:[object.material];
  for(const material of list){if(!material)continue;materials.add(material);for(const value of Object.values(material))if(value?.isTexture)textures.add(value)}
 });
 geometries.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());textures.forEach(item=>item.dispose());
};
export function createServiceScene(T,loader,notice,options={}){
 const requestedAssetBase=typeof options.assetBaseUrl==="string"&&options.assetBaseUrl.trim()?options.assetBaseUrl.trim():"./assets/";
 const ASSET_BASE=requestedAssetBase.endsWith("/")?requestedAssetBase:requestedAssetBase+"/";
 const scene=new T.Scene();scene.name="VEYROST_SERVICE_CREW_SCENE";scene.background=new T.Color(0x080d17);scene.fog=new T.FogExp2(0x080d17,.027);
 const camera=new T.PerspectiveCamera(38,innerWidth/innerHeight,.1,100);camera.position.set(8,6.2,11);camera.lookAt(0,1,0);
 const hemi=new T.HemisphereLight(0x9db8df,0x1a1d27,2.0);scene.add(hemi);
 const key=new T.DirectionalLight(0xffe1bd,4.0);key.position.set(-5,9,6);key.castShadow=true;key.shadow.mapSize.set(1536,1536);scene.add(key);
 const rim=new T.PointLight(0x4bcde8,30,18);rim.position.set(5,4,-4);scene.add(rim);
 const mat=(color,metalness=0,roughness=.5)=>new T.MeshStandardMaterial({color,metalness,roughness});
 const floor=new T.Mesh(new T.PlaneGeometry(40,40),mat(0x151b27,.25,.82));floor.rotation.x=-Math.PI/2;floor.position.y=-.04;floor.receiveShadow=true;scene.add(floor);
 const grid=new T.GridHelper(40,40,0x33435a,0x202b3b);grid.position.y=-.025;scene.add(grid);
 const wall=new T.Group();wall.position.set(0,0,-3.1);scene.add(wall);
 const concrete=mat(0x596271,.15,.86),dark=mat(0x101a27,.55,.35),cyan=mat(0x55dced,.45,.25),gold=mat(0xd5a75c,.65,.25),white=mat(0xdbe2ed,.35,.28);
 const panel=new T.Mesh(new T.BoxGeometry(6,3.6,.3),concrete);panel.position.y=1.8;panel.castShadow=true;panel.receiveShadow=true;wall.add(panel);
 const hole=new T.Mesh(new T.BoxGeometry(1.5,1.1,.34),mat(0x080b11,.1,.95));hole.position.set(0,1.9,.18);wall.add(hole);
 const mount=new T.Group();mount.position.set(0,1.9,.42);wall.add(mount);
 const button=new T.Mesh(new T.BoxGeometry(.8,.55,.13),dark);button.castShadow=true;mount.add(button);
 const screen=new T.Mesh(new T.BoxGeometry(.66,.4,.025),cyan);screen.position.z=.08;button.add(screen);
 const sockets=[];
 for(let i=0;i<7;i++){const s=new T.Mesh(new T.CylinderGeometry(.055,.055,.035,12),gold);s.rotation.x=Math.PI/2;s.position.set(-.48+i*.16,-.42,.24);mount.add(s);sockets.push(s)}
 // Procedural vehicle placeholder; replace by optimized Blender GLB via VEHICLE_ASSET.
 const vehicle=new T.Group();vehicle.position.set(-5,0,2.5);scene.add(vehicle);const vehicleProxy=new T.Group();vehicle.add(vehicleProxy);
 const body=new T.Mesh(new T.BoxGeometry(3.2,1.35,1.65),white);body.position.y=1.05;body.castShadow=true;vehicleProxy.add(body);
 const cabin=new T.Mesh(new T.BoxGeometry(1.7,.9,1.5),dark);cabin.position.set(-.15,2.05,0);vehicleProxy.add(cabin);
 const wind=new T.Mesh(new T.BoxGeometry(1.15,.56,.035),mat(0x4d8095,.55,.15));wind.position.set(.35,2.08,.77);vehicleProxy.add(wind);
 const wheels=[];for(const x of [-1.05,1.05])for(const z of [-.83,.83]){const w=new T.Mesh(new T.CylinderGeometry(.38,.38,.2,24),dark);w.rotation.x=Math.PI/2;w.position.set(x,.48,z);w.castShadow=true;vehicleProxy.add(w);wheels.push(w)}
 function makeDoor(side){const pivot=new T.Group();pivot.position.set(side*1.15,1.55,side*.79);vehicleProxy.add(pivot);const d=new T.Mesh(new T.BoxGeometry(.85,1.05,.09),white);d.position.set(side*.42,-.12,0);d.castShadow=true;pivot.add(d);return pivot}
 const leftDoor=makeDoor(-1),rightDoor=makeDoor(1);
 // A compact roof ladder deploys during crew exit and folds before departure.
 const ladderPivot=new T.Group();ladderPivot.name="service-ladder-pivot";ladderPivot.userData.role="deployable-service-ladder";
 ladderPivot.position.set(-.95,2.48,0);vehicle.add(ladderPivot);
 const ladderRailMaterial=mat(0xd5a75c,.72,.28);
 for(const side of [-1,1]){
  const rail=new T.Mesh(new T.BoxGeometry(2.65,.07,.07),ladderRailMaterial);
  rail.position.set(1.325,0,side*.18);rail.castShadow=true;ladderPivot.add(rail);
 }
 for(let rung=0;rung<9;rung++){
  const step=new T.Mesh(new T.BoxGeometry(.065,.055,.38),dark);
  step.position.set(.18+rung*.28,0,0);step.castShadow=true;ladderPivot.add(step);
 }
 // Articulated procedural stand-in with pivots; replace by skinned Blender rigs for production.
 function makeRobot(color){
  const root=new T.Group();scene.add(root);const proxy=new T.Group();root.add(proxy);const shell=mat(color,.72,.24),joint=mat(0x242d3a,.75,.3),glow=mat(0x67e7f0,.35,.2);
  const torso=new T.Mesh(new T.BoxGeometry(.58,.76,.34),shell);torso.position.y=1.35;proxy.add(torso);
  const chest=new T.Mesh(new T.BoxGeometry(.34,.12,.025),glow);chest.position.set(0,1.45,.18);proxy.add(chest);
  const headPivot=new T.Group();headPivot.position.set(0,1.82,0);proxy.add(headPivot);
  const head=new T.Mesh(new T.BoxGeometry(.4,.38,.36),shell);head.position.y=.13;headPivot.add(head);
  const visor=new T.Mesh(new T.BoxGeometry(.29,.1,.025),glow);visor.position.set(0,.16,.19);headPivot.add(visor);
  const limbs=[];
  for(const side of [-1,1]){
   const shoulder=new T.Group();shoulder.position.set(side*.38,1.62,0);proxy.add(shoulder);
   const upper=new T.Mesh(new T.CylinderGeometry(.105,.13,.48,12),shell);upper.position.y=-.25;shoulder.add(upper);
   const elbow=new T.Group();elbow.position.y=-.5;shoulder.add(elbow);
   const fore=new T.Mesh(new T.CylinderGeometry(.075,.095,.43,12),joint);fore.position.y=-.21;elbow.add(fore);
   const hand=new T.Group();hand.position.y=-.43;elbow.add(hand);
   const palm=new T.Mesh(new T.BoxGeometry(.16,.1,.2),shell);hand.add(palm);
   for(let f=0;f<4;f++){const finger=new T.Mesh(new T.BoxGeometry(.025,.12,.035),joint);finger.position.set(-.06+f*.04,-.09,.07);hand.add(finger)}
   const hip=new T.Group();hip.position.set(side*.19,.98,0);proxy.add(hip);
   const thigh=new T.Mesh(new T.CylinderGeometry(.12,.15,.48,12),shell);thigh.position.y=-.24;hip.add(thigh);
   const knee=new T.Group();knee.position.y=-.48;hip.add(knee);
   const shin=new T.Mesh(new T.CylinderGeometry(.075,.11,.43,12),joint);shin.position.y=-.21;knee.add(shin);
   const foot=new T.Mesh(new T.BoxGeometry(.2,.1,.34),shell);foot.position.set(0,-.45,.1);knee.add(foot);
   limbs.push({shoulder,elbow,hand,hip,knee,side});
  }
  root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});return {root,proxy,limbs,headPivot,torso,rig:null};
 }
 const tech=makeRobot(0xbcc8d8),assistant=makeRobot(0x657caa);
 tech.root.position.set(1.05,0,-2.0);assistant.root.position.set(-1.2,0,-2.0);
 const probe=new T.Group();probe.name="technician-diagnostic-probe";probe.userData.role="seven-wire-contact-probe";
 const probeBody=new T.Mesh(new T.CylinderGeometry(.025,.032,.24,10),dark);probeBody.rotation.x=Math.PI/2;probeBody.position.z=.12;probe.add(probeBody);
 const probeGrip=new T.Mesh(new T.CylinderGeometry(.042,.042,.075,10),gold);probeGrip.rotation.x=Math.PI/2;probeGrip.position.z=.035;probe.add(probeGrip);
 const probeTipMaterial=new T.MeshStandardMaterial({color:0x8ff8ff,emissive:0x0a9bb8,emissiveIntensity:1.5,metalness:.2,roughness:.22});
 const probeTip=new T.Mesh(new T.SphereGeometry(.036,12,10),probeTipMaterial);probeTip.position.z=.26;probe.add(probeTip);
 probe.position.set(0,.02,.12);probe.visible=false;tech.limbs[1].hand.add(probe);
 const cableMat=[0xe1b75f,0x4fd3dc,0xe66c73,0x8bc18b,0x9c8cff,0xd6e2ee,0xd68b54].map(c=>mat(c,.25,.32));
 const cables=[];
 for(let i=0;i<7;i++){const curve=new T.CatmullRomCurve3([new T.Vector3(0,0,0),new T.Vector3(0,.1,0),new T.Vector3(0,.2,0)]);const mesh=new T.Mesh(new T.TubeGeometry(curve,20,.018,6,false),cableMat[i]);scene.add(mesh);cables.push(mesh)}
 let reducedMotion=false;
 let disposed=false;
 const assetControllers=new Set();
 const assetStates={vehicle:"loading",technician:"loading",assistant:"loading"};
 const assetWarnings=[];
 const rigAliases={idle:["idle","stand","breathing"],walk:["walk","walking","locomotion"],repair:["repair","work","working","connect"],board:["enter","boarding","sit"]};
 const updateAssetNotice=()=>{
  const states=Object.values(assetStates);
  const loaded=states.filter(value=>value==="loaded").length;
  const fallback=states.filter(value=>value==="fallback").length;
  if(notice&&typeof notice==="object")notice.textContent=fallback
   ? `${loaded}/3 rigged assets loaded · ${fallback} procedural fallback active`
   : `${loaded}/3 rigged assets loaded`;
 };
 function disposeGltf(gltf){disposeObject(gltf?.scene)}
 function bindRobotAsset(actor,gltf,kind){
  if(disposed){disposeGltf(gltf);return}
  const model=gltf.scene;
  const bones={};model.traverse(o=>{if(o.isBone)bones[o.name.toLowerCase()]=o});
  const mixer=new T.AnimationMixer(model),actions={};
  for(const clip of gltf.animations||[])actions[clip.name.toLowerCase()]=mixer.clipAction(clip);
  const required=["upper_arm_l","forearm_l","hand_l","upper_arm_r","forearm_r","hand_r"];
  const clips=["idle","walk","repair","board"];
  if(!required.every(name=>bones[name])||!clips.every(name=>actions[name])){
   assetStates[kind]="fallback";assetWarnings.push(kind+" rig contract incomplete");disposeGltf(gltf);updateAssetNotice();return;
  }
  actor.proxy.visible=false;actor.root.add(model);
  model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
  const headBone=Object.values(bones).find(bone=>/head/i.test(bone.name))||null;
  const neckBone=Object.values(bones).find(bone=>/neck/i.test(bone.name))||null;
  actor.rig={mixer,actions,bones,model,active:null,headBone,neckBone,headBase:headBone?.rotation.clone()??null,neckBase:neckBone?.rotation.clone()??null};
  if(actor===tech&&bones.hand_r){
   actor.limbs[1].hand.remove(probe);
   bones.hand_r.add(probe);
   probe.position.set(0,.02,.12);
   probe.rotation.set(0,0,0);
  }
  assetStates[kind]="loaded";updateAssetNotice();
 }
 function bindVehicleAsset(gltf){
  if(disposed){disposeGltf(gltf);return}
  const model=gltf.scene;
  const left=model.getObjectByName("door_left_pivot")||model.getObjectByName("Door_Left_Pivot");
  const right=model.getObjectByName("door_right_pivot")||model.getObjectByName("Door_Right_Pivot");
  if(!left||!right){assetStates.vehicle="fallback";assetWarnings.push("vehicle hinge contract incomplete");disposeGltf(gltf);updateAssetNotice();return}
  model.name="service-vehicle-glb";vehicle.add(model);
  model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
  vehicleProxy.visible=false;
  leftDoor.parent?.remove(leftDoor);rightDoor.parent?.remove(rightDoor);
  vehicle.userData.leftDoor=left;vehicle.userData.rightDoor=right;
  assetStates.vehicle="loaded";updateAssetNotice();
 }
 async function loadGLBAsset(filename,onLoad,onError){
  const controller=new AbortController();
  assetControllers.add(controller);
  try{
   const result=await loadGltfAsset({
    filename,
    baseUrl:ASSET_BASE,
    loader,
    signal:controller.signal
   });
   if(disposed){disposeGltf(result.gltf);return}
   onLoad(result.gltf);
  }catch(error){
   if(!disposed)onError(error);
  }finally{
   assetControllers.delete(controller);
  }
 }
 const markFallback=(kind,error)=>{
  assetStates[kind]="fallback";
  assetWarnings.push(kind+" asset unavailable: "+(error?.message||"unknown error"));
  updateAssetNotice();
 };
 loadGLBAsset("service-vehicle.glb",bindVehicleAsset,error=>markFallback("vehicle",error));
 loadGLBAsset("robot-technician.glb",g=>bindRobotAsset(tech,g,"technician"),error=>markFallback("technician",error));
 loadGLBAsset("robot-assistant.glb",g=>bindRobotAsset(assistant,g,"assistant"),error=>markFallback("assistant",error));
function getHandWorld(actor,side){
  actor.root.updateMatrixWorld(true);
  const bone=actor.rig?.bones[`hand_${side}`];
  if(bone)return bone.getWorldPosition(new T.Vector3());
  return actor.limbs[side==="r"?1:0].hand.getWorldPosition(new T.Vector3());
 }
 function aimSkinnedArm(actor,side,target){
  const rig=actor.rig;if(!rig)return;
  const upper=rig.bones[`upper_arm_${side}`],fore=rig.bones[`forearm_${side}`],hand=rig.bones[`hand_${side}`];
  if(!upper||!fore||!hand)return;
  actor.root.updateMatrixWorld(true);
  const shoulder=upper.getWorldPosition(new T.Vector3());
  const upperLength=fore.position.length(),foreLength=hand.position.length();
  const delta=target.clone().sub(shoulder),rawDistance=delta.length();
  if(rawDistance<1e-4||upperLength<1e-4||foreLength<1e-4)return;
  const distance=clamp(rawDistance,Math.abs(upperLength-foreLength)+.015,upperLength+foreLength-.015);
  const direction=delta.normalize();
  const pole=new T.Vector3(side==="l"?-1:1,0,0);
  let perpendicular=new T.Vector3().crossVectors(direction,pole);
  if(perpendicular.lengthSq()<1e-5)perpendicular.crossVectors(direction,new T.Vector3(0,1,0));
  perpendicular.normalize();
  const along=(upperLength*upperLength-foreLength*foreLength+distance*distance)/(2*distance);
  const height=Math.sqrt(Math.max(0,upperLength*upperLength-along*along));
  const elbowTarget=shoulder.clone().addScaledVector(direction,along).addScaledVector(perpendicular,height);
  const aimBone=(bone,child,from,to)=>{
   const parent=bone.parent;
   parent.updateWorldMatrix(true,false);
   const inverse=parent.getWorldQuaternion(new T.Quaternion()).invert();
   const localDirection=to.clone().sub(from).normalize().applyQuaternion(inverse);
   const restDirection=child.position.clone().normalize();
   bone.quaternion.setFromUnitVectors(restDirection,localDirection);
   actor.root.updateMatrixWorld(true);
  };
  aimBone(upper,fore,shoulder,elbowTarget);
  const elbow=fore.getWorldPosition(new T.Vector3());
  aimBone(fore,hand,elbow,target);
  actor.root.updateMatrixWorld(true);
 }
 function updateCableMeshes(time){
  cables.forEach((c,i)=>{
   const wire=WIRE_CONNECTIONS[i];
   const startTime=wire.start;
   if(time<startTime){c.visible=false;c.userData.locked=false;return}
   if(c.userData.locked)return;
   const progress=reducedMotion?(time>=startTime+wire.duration?1:0):wireProgress(time,i);
   const end=sockets[i].getWorldPosition(new T.Vector3());
   const start=getHandWorld(assistant,"r"),tip=start.clone().lerp(end,progress);
   const curve=new T.CatmullRomCurve3([start,new T.Vector3((start.x+end.x)/2,1.65,-2.0),tip]);
   const nextGeometry=new T.TubeGeometry(curve,18,.018,6,false);
   c.geometry.dispose();c.geometry=nextGeometry;c.visible=true;c.userData.locked=progress>=1;
  });
 }
 function setRigAction(actor,state){
  if(!actor.rig||reducedMotion)return;
  const wanted=Object.keys(actor.rig.actions).find(name=>rigAliases[state].some(alias=>name.includes(alias)));
  if(wanted===actor.rig.active)return;
  if(actor.rig.active)actor.rig.actions[actor.rig.active]?.fadeOut(.18);
  if(wanted){actor.rig.actions[wanted].reset().fadeIn(.18).play();actor.rig.active=wanted}else actor.rig.active=null;
 }
 const sequenceController=createSequenceController();
 const seq={
  lastCableUpdate:-Infinity,
  get time(){return sequenceController.snapshot().time},
  get running(){return sequenceController.snapshot().running},
  play(){sequenceController.play();this.lastCableUpdate=-Infinity;updatePose(0);updateCableMeshes(0);},
  pause(){sequenceController.pause();},
  resume(){sequenceController.resume();},
  reset(){sequenceController.reset();this.lastCableUpdate=0;updatePose(0);updateCableMeshes(0);},
  advance(delta){return sequenceController.advance(delta);},
  snapshot(){return sequenceController.snapshot();}
 };
 function updatePose(t){
  const phase=(start,end)=>reducedMotion?(t>=end?1:0):smooth((t-start)/(end-start));
  const approach=phase(0,3),doorsOut=phase(3,4),exit=phase(4,7),walk=phase(7,11),repair=phase(11,31),returnWalk=phase(35,40),board=phase(40,44),depart=phase(44,46);
  const ladderFold=phase(40,44),climb=reducedMotion?0:smooth((t-7)/1.7)*(1-smooth((t-8.7)/2.3));
  ladderPivot.rotation.z=phase(4,7)*(1-ladderFold)*1.18;
  vehicle.position.x=-5+approach*1.5-depart*7;
  const doorL=vehicle.userData.leftDoor||leftDoor,doorR=vehicle.userData.rightDoor||rightDoor;
  doorL.rotation.y=-doorsOut*.95+phase(40,41)*.95;
  doorR.rotation.y=doorsOut*.95-phase(40,41)*.95;
  for(const [i,actor] of [[0,tech],[1,assistant]]){
   const startX=i===0?-4:-4.8,goalX=i===0?1.05:-1.2;
   const out=clamp(walk,0,1),back=returnWalk;
   const x=startX+.38*exit+(goalX-(startX+.38))*out+(startX-goalX)*back+board*(i===0?-.3:.3);
   const z=2.5-.35*exit-4.15*out+4.15*back+.35*board;
   const climbOffset=climb*(i===0?1.22:.92);
   const shiftIn=reducedMotion?(t>=14?1:0):smooth((t-12.4)/1.6);
   const shiftOut=reducedMotion?(t>=35?1:0):smooth((t-31)/4);
   const repairShift=i===0?1.05*shiftIn*(1-shiftOut):0;
   actor.root.position.set(x-repairShift,climbOffset,z);
   actor.root.rotation.y=repair>.05&&repair<.8?(i===0?-.18:.18):0;
   const gait=reducedMotion?0:(walk>0&&walk<1?Math.sin(t*9+i)*.55:returnWalk>0&&returnWalk<1?Math.sin(t*9+i)*.55:0);
   actor.limbs.forEach((l,j)=>{l.hip.rotation.x=(j===0?1:-1)*gait;l.knee.rotation.x=Math.max(0,-gait)*.8;l.shoulder.rotation.x=-gait*.45;l.elbow.rotation.z=i===0?-.35:.15});
   const rigState=((walk>0&&walk<1)||(returnWalk>0&&returnWalk<1))?"walk":repair>0&&repair<1?"repair":board>0&&board<1?"board":"idle";
   setRigAction(actor,rigState);
  }
  // Button is detached during the repair interval, then returned to its mount.
  const detached=t>=11&&t<31;
  tech.ikTargets=[];

  const tugging=detached&&t<14;
  const tugProgress=clamp((t-11)/3,0,1);
  const tugOffset=tugging&&!reducedMotion?Math.sin(tugProgress*Math.PI*6)*.12:0;
  const menuCenter=new T.Vector3(.85+tugOffset,2.05+(tugging?Math.sin(tugProgress*Math.PI*2)*.035:0),-2.35);
  const menuLeftTarget=menuCenter.clone().add(new T.Vector3(-.4,-.02,0));
  const menuRightTarget=menuCenter.clone().add(new T.Vector3(.28,-.02,0));
  tech.ikTargets=detached?[{side:"l",target:menuLeftTarget}]:[];
  if(tugging)tech.ikTargets.push({side:"r",target:menuRightTarget});
  if(detached){mount.remove(button);scene.add(button);button.position.copy(menuCenter);button.rotation.y=-.16+(tugging?tugOffset*.35:0)}
  else{if(button.parent!==mount){scene.remove(button);mount.add(button)}button.position.set(0,0,0);button.rotation.set(0,0,0)}
  // Two-bone IK aims both technician hands at the detached MENU.
  function aimArm(actor,limb,target){
   actor.root.updateMatrixWorld(true);
   const local=actor.root.worldToLocal(target.clone());
   const solution=solvePlanarTwoBone(local.x-limb.side*.38,local.y-1.62,.5,.43);
   limb.shoulder.rotation.z=solution.shoulder;
   limb.elbow.rotation.z=solution.elbow;
  }
  if(t>=11&&t<31){
   aimArm(tech,tech.limbs[0],menuLeftTarget);
   if(tugging){
    aimArm(tech,tech.limbs[1],menuRightTarget);
    assistant.ikTargets=[
     {side:"l",target:menuCenter.clone().add(new T.Vector3(-.28,-.02,0))},
     {side:"r",target:menuRightTarget}
    ];
    aimArm(assistant,assistant.limbs[0],assistant.ikTargets[0].target);
    aimArm(assistant,assistant.limbs[1],assistant.ikTargets[1].target);
   }else assistant.ikTargets=[];
  }else assistant.ikTargets=[];
  const activeWire=WIRE_CONNECTIONS.find(wire=>t>=wire.start&&t<wire.start+wire.duration);
  probe.visible=Boolean(activeWire);
  if(activeWire){
   const end=sockets[activeWire.index].getWorldPosition(new T.Vector3());
   const connectionTarget=end.clone().add(new T.Vector3(0,.04,.08));
   const probeTarget=end.clone().add(new T.Vector3(0,.08,.12));
   assistant.ikTargets=[{side:"r",target:connectionTarget}];
   tech.ikTargets.push({side:"r",target:probeTarget});
   aimArm(assistant,assistant.limbs[1],connectionTarget);
   aimArm(tech,tech.limbs[1],probeTarget);
   probeTipMaterial.emissiveIntensity=reducedMotion?1.5:1.2+Math.sin(t*18)*.55;
   probeTip.scale.setScalar(reducedMotion?1:0.9+Math.sin(t*14)*.1);
  }else{
   probeTipMaterial.emissiveIntensity=1.5;
   probeTip.scale.setScalar(1);
  }
  if(t>=31&&t<35){
   const verifyTarget=menuCenter.clone().add(new T.Vector3(.28,-.02,.08));
   tech.ikTargets=[{side:"r",target:verifyTarget}];
   assistant.ikTargets=[{side:"l",target:menuCenter.clone().add(new T.Vector3(-.28,-.02,.08))}];
   aimArm(tech,tech.limbs[1],verifyTarget);
   aimArm(assistant,assistant.limbs[0],assistant.ikTargets[0].target);
  }
 }
 updatePose(0);
 function applyCharacterPerformance(t){
  const action=getDialogueActionAt(t);
  if(!action)return;
  const speaker=action.actor==="technician"?tech:assistant;
  const listener=speaker===tech?assistant:tech;
  const focus=action.focus==="vehicle"
   ? new T.Vector3(-4,1.65,2.5)
   : action.focus==="menu"
    ? new T.Vector3(.85,2.05,-2.35)
    : action.focus==="wire"
     ? sockets[action.wireIndex??0].getWorldPosition(new T.Vector3())
     : new T.Vector3(0,1.8,-3.1);
  const listenerTarget=speaker.root.position.clone().add(new T.Vector3(0,1.7,0));
  const gestureProgress=reducedMotion?0:smooth((t-action.at)/.28)*(1-smooth((t-(action.at+1.35))/.42));
  const headTurn=(actor,target)=>{
   const dx=target.x-actor.root.position.x;
   const dz=target.z-actor.root.position.z;
   return clamp(Math.atan2(dx,dz)-actor.root.rotation.y,-.62,.62);
  };
  const applyHead=(actor,yaw,pitch,roll)=>{
   if(actor.rig?.headBone&&actor.rig.headBase){
    const base=actor.rig.headBase;
    actor.rig.headBone.rotation.set(base.x+pitch,base.y+yaw,base.z+roll);
    if(actor.rig.neckBone&&actor.rig.neckBase){
     const neck=actor.rig.neckBase;
     actor.rig.neckBone.rotation.set(neck.x+pitch*.28,neck.y+yaw*.32,neck.z+roll*.2);
    }
   }else actor.headPivot.rotation.set(pitch,yaw,roll);
  };
  const speakerYaw=headTurn(speaker,focus)*gestureProgress;
  const listenerYaw=headTurn(listener,listenerTarget)*gestureProgress;
  const speakerPitch=(["probe","inspect","verify"].includes(action.gesture)?0.12:action.gesture==="signal"?-.035:0)*gestureProgress;
  const nod=reducedMotion||!["nod","acknowledge","connect","verify","wave"].includes(action.listenerGesture)
   ? 0
   : Math.sin((t-action.at)*8)*.055*gestureProgress;
  applyHead(speaker,speakerYaw,speakerPitch,action.gesture==="signal"?-.035*gestureProgress:0);
  applyHead(listener,listenerYaw,-.025*gestureProgress+nod,0);
 }
 function update(dt){
  if(disposed)return;
  if(seq.running){
   const state=seq.advance(Math.max(0,Math.min(Number(dt)||0,.1)));
   updatePose(state.time);
   if(state.time-seq.lastCableUpdate>=.08){updateCableMeshes(state.time);seq.lastCableUpdate=state.time}
  }
  for(const actor of [tech,assistant]){
   if(seq.running&&!reducedMotion)actor.rig?.mixer.update(dt);
   for(const target of actor.ikTargets||[])aimSkinnedArm(actor,target.side,target.target);
   actor.root.updateMatrixWorld(true);
  }
  applyCharacterPerformance(seq.time);
 }
 function setQuality(tier){
  const max=tier==="cinematic"?1536:tier==="balanced"?1024:512;
  key.shadow.mapSize.set(max,max);key.shadow.needsUpdate=true;
 }
 function setReducedMotion(value){
  reducedMotion=Boolean(value);
  for(const actor of [tech,assistant])if(actor.rig)actor.rig.mixer.timeScale=reducedMotion?0:1;
  updatePose(seq.time);updateCableMeshes(seq.time);
  return reducedMotion;
 }
 function getSnapshot(){
  return Object.freeze({...seq.snapshot(),reducedMotion,assets:Object.freeze({...assetStates}),warnings:Object.freeze([...assetWarnings])});
 }
 function dispose(){
  if(disposed)return;
  disposed=true;seq.pause();
  for(const controller of assetControllers)controller.abort();
  assetControllers.clear();
  for(const actor of [tech,assistant]){
   actor.rig?.mixer.stopAllAction();
   if(actor.rig)actor.rig.mixer.uncacheRoot(actor.rig.model);
  }
  const geometries=new Set(),materials=new Set(),textures=new Set();
  scene.traverse(object=>{
   if(object.geometry)geometries.add(object.geometry);
   const list=Array.isArray(object.material)?object.material:[object.material];
   for(const material of list){
    if(!material)continue;materials.add(material);
    for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
   }
  });
  geometries.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());textures.forEach(item=>item.dispose());
  scene.clear();
 }
 return {scene,camera,sequence:seq,update,setQuality,setReducedMotion,getSnapshot,dispose};
}
