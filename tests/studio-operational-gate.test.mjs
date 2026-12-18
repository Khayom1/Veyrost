import test from 'node:test';
import assert from 'node:assert/strict';
import {studioOperationalGate,studioOperationalSurfaces} from '../scripts/studio-operational-gate.mjs';

const samples=()=>studioOperationalSurfaces.map(([method,path,status],i)=>({method,path,status,ok:true,elapsedMs:i+1}));
const gate=(samples,mode='live-read-only',outboundAttempts=0)=>studioOperationalGate({mode,samples,outboundAttempts});

test('F06 exact public and private boundary counts remain separate; no private readiness inference',()=>{
 const live=gate(samples());
 assert.deepEqual(live.groups,{public:{expected:25,passed:25,failed:0,missing:0},privateBoundary:{expected:15,passed:15,failed:0,missing:0}});
 assert.equal(live.privateAvailability,'not-assessed');
 assert.deepEqual(live.latency,{scope:'successful-public-samples-single-observer',sampleCount:25,p50Ms:13,p95Ms:24});
 assert.equal(live.passed,true);
 assert.equal(gate(samples(),'synthetic-local').latency,null);
});
test('F06 public health can pass while private exposure blocks release and vice versa',()=>{
 const privateExposed=samples();
 privateExposed.find(x=>x.path==='/api/cloud-repository').status=200;
 const first=gate(privateExposed);
 assert.equal(first.passed,false);
 assert.equal(first.groups.public.passed,25);
 assert.deepEqual(first.actions,['HOLD_RELEASE_REVIEW_PRIVATE_BOUNDARY']);
 const publicOutage=samples();
 Object.assign(publicOutage.find(x=>x.path==='/healthz'),{status:503,reason:'private-token-must-not-be-in-summary'});
 const second=gate(publicOutage);
 assert.equal(second.passed,false);
 assert.equal(second.groups.privateBoundary.passed,15);
 assert.deepEqual(second.actions,['HOLD_RELEASE_COMPARE_PUBLIC_ARTIFACT_ORIGIN']);
 assert.doesNotMatch(JSON.stringify(second),/private-token/);
});
test('F06 missing, duplicate, wrong-route, malformed timings and reference egress fail closed',()=>{
 const absent=gate(samples().slice(0,-1));
 assert.deepEqual(absent.actions,['HOLD_RELEASE_REPEAT_INCOMPLETE_AUDIT']);
 const bad=samples();bad.push(bad[0]);
 assert.equal(gate(bad).groups.public.failed,1);
 const wrong=samples();wrong[0]={...wrong[0],path:'/not-the-reviewed-route'};
 assert.equal(gate(wrong).passed,false);
 const latency=samples();latency[0].elapsedMs=NaN;
 assert.equal(gate(latency).groups.public.failed,1);
 assert.deepEqual(gate(samples(),'synthetic-local',1).actions,['HOLD_RELEASE_REVIEW_REFERENCE_EGRESS']);
});
