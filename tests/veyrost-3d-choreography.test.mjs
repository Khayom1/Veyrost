import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SEQUENCE_DURATION, WIRE_CONNECTIONS, wireProgress } from "../3d/src/sequence-contract.mjs";
import { getDialogueCue } from "../3d/src/dialogue.mjs";

const scene = fs.readFileSync("3d/src/scene.js", "utf8");

test("the existing service vehicle carries a deployable nine-rung roof ladder", () => {
  assert.match(scene, /service-ladder-pivot/);
  assert.match(scene, /deployable-service-ladder/);
  assert.match(scene, /for\(const side of \[-1,1\]\)/);
  assert.match(scene, /for\(let rung=0;rung<9;rung\+\+\)/);
  assert.match(scene, /ladderPivot\.rotation\.z=phase\(4,7\)\*\(1-ladderFold\)\*1\.18/);
});

test("both robots follow a bounded three-dimensional exit and ladder-climb path", () => {
  assert.match(scene, /const approach=phase\(0,3\),doorsOut=phase\(3,4\),exit=phase\(4,7\),walk=phase\(7,11\)/);
  assert.match(scene, /climb=reducedMotion\?0:smooth\(\(t-7\)\/1\.7\)\*\(1-smooth\(\(t-8\.7\)\/2\.3\)\)/);
  assert.match(scene, /const climbOffset=climb\*\(i===0\?1\.22:\.92\)/);
  assert.match(scene, /actor\.root\.position\.set\(x-repairShift,climbOffset,z\)/);
});

test("both rigged robots hold the same moving MENU control during the tug-of-war handoff", () => {
  assert.match(scene, /const tugging=detached&&t<14/);
  assert.match(scene, /Math\.sin\(tugProgress\*Math\.PI\*6\)\*\.12/);
  assert.match(scene, /tech\.ikTargets=detached\?/);
  assert.match(scene, /if\(tugging\)\{\s*aimArm\(tech,tech\.limbs\[1\],menuRightTarget\);\s*assistant\.ikTargets=\[/);
  assert.match(scene, /aimArm\(assistant,assistant\.limbs\[0\]/);
  assert.match(scene, /aimArm\(assistant,assistant\.limbs\[1\]/);
  assert.match(scene, /button\.position\.copy\(menuCenter\)/);
});

test("the seven cable connectors remain independently timed after the handoff", () => {
  assert.equal(SEQUENCE_DURATION, 46);
  assert.equal(WIRE_CONNECTIONS.length, 7);
  for (const wire of WIRE_CONNECTIONS) {
    assert.equal(wireProgress(wire.start, wire.index), 0);
    assert.equal(wireProgress(wire.start + wire.duration, wire.index), 1);
  }
  assert.match(scene, /const wire=WIRE_CONNECTIONS\[i\]/);
  assert.match(scene, /WIRE_CONNECTIONS\.find\(wire=>t>=wire\.start/);
});

test("service-scene asset loading can target the shared 3D asset directory without a DOM notice", () => {
  assert.match(scene, /options\.assetBaseUrl/);
  assert.match(scene, /const ASSET_BASE=requestedAssetBase\.endsWith\("\/"\)/);
  assert.match(scene, /if\(notice&&typeof notice==="object"\)notice\.textContent/);
  assert.match(scene, /service-vehicle\.glb/);
  assert.match(scene, /robot-technician\.glb/);
  assert.match(scene, /robot-assistant\.glb/);
});

test("the technician carries a diagnostic probe on the rigged or procedural right hand during all seven cable checks", () => {
  assert.match(scene, /technician-diagnostic-probe/);
  assert.match(scene, /bones\.hand_r\.add\(probe\)/);
  assert.match(scene, /tech\.limbs\[1\]\.hand\.add\(probe\)/);
  assert.match(scene, /probe\.visible=Boolean\(activeWire\)/);
  assert.match(scene, /tech\.ikTargets\.push\(\{side:"r",target:probeTarget\}\)/);
  assert.match(scene, /probeTipMaterial\.emissiveIntensity/);
});

test("speaker attention and listener acknowledgement use the shared deterministic timeline", () => {
  assert.match(scene, /getDialogueActionAt\(t\)/);
  assert.match(scene, /applyCharacterPerformance\(seq\.time\)/);
  assert.match(scene, /headTurn\(speaker,focus\)/);
  assert.match(scene, /headTurn\(listener,listenerTarget\)/);
  assert.match(scene, /action\.listenerGesture/);
});

test("the existing dialogue explains the MENU handoff in English, Russian and Tajik", () => {
  for (const language of ["en", "ru", "tj"]) {
    const cue = getDialogueCue("INDIVIDUAL_WIRE_CONNECTIONS", language);
    assert.ok(cue);
    assert.match(cue.text, /MENU/);
  }
});
