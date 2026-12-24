import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

// This CLI can print a plan, never connect or apply to a hosted database.
const pins=Object.freeze({
 'team-catalog-preflight.sql':'30517a947a160048db39f12282c691a720770fb5b063ed21335e4b2cf90d9ffa',
 'collaboration-schema.sql':'747b8a1babbc8d8af2c6e9af02400816f31039acb123b3270be6de7532bfe129',
 'project-schema.sql':'e8132bf3488af6c426b52043a7a9687a6f70e68d791ab21d207f58b5ffa3654f',
 'discussion-schema.sql':'9ba9f8d98eaf8a9330546c00d55b5ac227df271b95b04537ebdba48e107a1ff6',
 'profile-schema.sql':'6fced2770da9a623f08514c8aff8fffdab74a5950284838f31f8bcd20ece1ce9'});
const load=name=>readFileSync(new URL('../studio/'+name,import.meta.url),'utf8');
export function teamMigrationPlan(read=load){
 const sources={};
 for(const [name,pin] of Object.entries(pins)){
  const value=read(name);if(createHash('sha256').update(value).digest('hex')!==pin)throw Error('Unreviewed migration: '+name);
  sources[name]=value;
 }
 const check=sources['team-catalog-preflight.sql'].trim().replace(/;$/,'');
 const condition=(expect)=>"do $team_guard$ declare observed text; begin select stage into observed from (\n"+check+"\n) s; if observed is distinct from '"+expect+"' then raise exception 'Unexpected Studio catalog state: %',observed; end if; end $team_guard$;";
 const parts=["begin;","set local lock_timeout='2s';","set local statement_timeout='15s';",
  "do $$ begin if not pg_try_advisory_xact_lock(183647119,419001) then raise exception 'Studio team migration already in progress'; end if; end $$;",
  condition('baseline_no_team')];
 for(const name of Object.keys(pins).slice(1)){
  const raw=sources[name];if((raw.match(/^begin;$/gm)||[]).length!==1||(raw.match(/^commit;$/gm)||[]).length!==1||!raw.trimEnd().endsWith('commit;'))throw Error('Unexpected transaction envelope');
  parts.push('-- '+name+' sha256 '+pins[name],raw.replace(/^begin;$/m,'').replace(/^commit;\s*$/m,''));
 }
 parts.push(condition('team_catalog_present'),'commit;');
 return {sql:parts.join('\n'),pins,expectedBefore:'baseline_no_team',expectedAfter:'team_catalog_present'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const plan=teamMigrationPlan();const args=process.argv.slice(2);
 if(!args.length)console.log(JSON.stringify({before:plan.expectedBefore,after:plan.expectedAfter,pins},null,2));
 else if(args.length===1&&args[0]==='--emit-reviewed-plan')console.log(plan.sql);
 else{console.error('Usage: node scripts/studio-team-migration-plan.mjs [--emit-reviewed-plan]');process.exitCode=2;}
}
