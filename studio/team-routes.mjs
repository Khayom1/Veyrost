// Exact Fetch-native route witness shared by the edge and private Node runtime.
import {authRecoveryScript} from './team-auth-recovery.mjs';
export const studioOrigin='https://studio.veyrost.com';

const assets=new Map(Object.entries({
 '/api/personal-projects':'personal','/personal-projects':'personal','/personal-projects.js':'personal','/personal-projects.css':'personal',
 '/workspace-start':'onboard','/workspace-start.css':'onboard','/workspace-start.js':'onboard',
 '/projects':'projects','/project.js':'projects','/project.css':'projects','/api/projects':'projects',
 '/organizations':'org','/collaboration.js':'org','/collaboration.css':'org','/api/collaboration':'org',
 '/discussions':'discussions','/discussion.js':'discussions','/discussion.css':'discussions','/api/discussions':'discussions',
 '/profile':'profile','/profile.js':'profile','/profile.css':'profile','/api/profile':'profile',
 [authRecoveryScript]:'recovery','/auth/start':'auth','/auth/callback':'auth','/auth/logout':'auth','/repositories':'start','/workspace':'start'
}));
export const ownsStudioTeamPath=path=>assets.has(path);
export const studioTeamScope=path=>assets.get(path);
