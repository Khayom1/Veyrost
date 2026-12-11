// Local lab metrics only. No production RUM, telemetry, score or INP claim.
export function maxLayoutShiftSession(entries){
 const valid=entries.filter(x=>!x.hadRecentInput&&Number.isFinite(x.startTime)&&x.startTime>=0&&Number.isFinite(x.value)&&x.value>=0).sort((a,b)=>a.startTime-b.startTime);
 let maximum=0,sum=0,start=0,previous=0;
 for(const x of valid){
  if(sum===0||x.startTime-previous>=1000||x.startTime-start>=5000){sum=x.value;start=x.startTime}
  else sum+=x.value;
  previous=x.startTime;maximum=Math.max(maximum,sum);
 }
 return maximum;
}
export function summarizeLabSample(raw){
 const metric=(value,precision=1)=>Number.isFinite(value)&&value>=0?Math.round(value*precision)/precision:null;
 return {fcpMs:metric(raw.fcp),lcpMs:metric(raw.lcp),cls:raw.supported?.includes("layout-shift")?metric(maxLayoutShiftSession(raw.shifts??[]),10000):null,ttfbMs:metric(raw.ttfb),domContentLoadedMs:metric(raw.dcl),loadMs:metric(raw.load),resourceCount:metric(raw.resources),transferBytes:metric(raw.transferBytes),longTaskCount:raw.supported?.includes("longtask")?metric(raw.longTaskCount):null,inpMs:null};
}

// Synthetic input-to-next-frame approximation, not paint completion or field INP.
export function summarizeSearchFrameSamples(samples){
 const values=Array.isArray(samples)?samples.filter(v=>Number.isFinite(v)&&v>=0).sort((a,b)=>a-b):[];
 const percentile=p=>values.length?Math.round(values[Math.ceil(values.length*p)-1]*10)/10:null;
 return {samples:values.length,p50Ms:percentile(.5),p75Ms:percentile(.75),maxMs:percentile(1)};
}
