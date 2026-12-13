# VEYROST MATTER ENGINE — development prototype

This repository contains a browser-native 2D interaction-physics core and experimental 3D spatial-engine modules.

## Included in the current source

- Dependency-free 2D physics core for UI objects.
- Mass, elasticity, friction and bounded compression properties.
- AABB collision resolution with separation and impulse response.
- Viewport containment so an object cannot cross workspace walls.
- Protected-component state machine: first detach attempt resists; the second releases the component.
- Repair/reset API that restores a protected component to its original mount.
- Experimental Three.js perspective scene and independent depth-axis collision module.
- Regression tests for physics, spatial math, depth physics and protected controls.

## Experimental integration status

The 2D Matter lab and 3D Spatial Lab are experimental source modules, not supported corporate services. See [Spatial engine](README-SPATIAL-ENGINE.md) and [3D simulation](3d/README.md) for the same-scene service crew, protected controls, localized dialogue and spatial audio already described in source. The official corporate architecture is defined in [company status](PROJECT-STATUS.md). Do not infer live availability from a local route or source test.

## Remaining validation

- Physical Android, tablet and desktop acceptance, cross-browser and sustained-performance checks.
- Verify exact source and isolated integration evidence for the intended release. Do not infer production readiness from the presence of an engine module.

## Run checks

```sh
node --check matter-engine.js
node --check spatial-math.mjs
node --check spatial-world.mjs
node --test tests/*.test.cjs tests/*.test.mjs
node scripts/project-status.mjs
```
