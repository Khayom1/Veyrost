import test from "node:test";
import assert from "node:assert/strict";
import {maxLayoutShiftSession,summarizeLabSample,summarizeSearchFrameSamples} from "../scripts/portal-lab-metrics.mjs";
test("layout shift sessions exclude recent input and use maximum bounded session",()=>{
 const shifts=[{startTime:100,value:.1},{startTime:200,value:.2},{startTime:900,value:.9,hadRecentInput:true},{startTime:1300,value:.05},{startTime:1400,value:.03},{startTime:9000,value:.2},{startTime:9900,value:.15}];
 assert.ok(Math.abs(maxLayoutShiftSession(shifts)-.35)<1e-10);
 assert.equal(maxLayoutShiftSession([{startTime:0,value:.1},{startTime:999,value:.2},{startTime:1998,value:.1},{startTime:2997,value:.1},{startTime:3996,value:.1},{startTime:4995,value:.1},{startTime:5000,value:.9}]),.9);
 assert.equal(maxLayoutShiftSession([{startTime:1,value:NaN},{startTime:2,value:1,hadRecentInput:true}]),0);
});
test("missing measurements remain unknown, not zero or simulated INP",()=>{
 const absent=summarizeLabSample({supported:[],shifts:[]});
 assert.equal(absent.lcpMs,null);assert.equal(absent.cls,null);assert.equal(absent.inpMs,null);
 const sample=summarizeLabSample({supported:["layout-shift","longtask"],shifts:[],fcp:123.4,lcp:456.7,ttfb:20.4,resources:7,transferBytes:1024,longTaskCount:0});
 assert.equal(sample.lcpMs,457);assert.equal(sample.cls,0);assert.equal(sample.longTaskCount,0);assert.equal(sample.inpMs,null);
});

test("synthetic search frame timing preserves missing values and uses nearest-rank percentiles",()=>{
 assert.deepEqual(summarizeSearchFrameSamples([]),{samples:0,p50Ms:null,p75Ms:null,maxMs:null});
 assert.deepEqual(summarizeSearchFrameSamples([40,10,30,20,NaN,-1,Infinity]),{samples:4,p50Ms:20,p75Ms:30,maxMs:40});
 assert.deepEqual(summarizeSearchFrameSamples([12.345]),{samples:1,p50Ms:12.3,p75Ms:12.3,maxMs:12.3});
});
